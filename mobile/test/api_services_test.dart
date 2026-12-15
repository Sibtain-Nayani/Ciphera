import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import 'package:ciphera_mobile/models/entity.dart';
import 'package:ciphera_mobile/providers/rules_provider.dart';
import 'package:ciphera_mobile/services/api_client.dart';
import 'package:ciphera_mobile/services/auth_service.dart';
import 'package:ciphera_mobile/services/dashboard_service.dart';
import 'package:ciphera_mobile/services/document_service.dart';
import 'package:ciphera_mobile/services/health_service.dart';
import 'package:ciphera_mobile/services/redaction_service.dart';
import 'package:ciphera_mobile/services/token_storage.dart';

void main() {
  setUp(() {
    TokenStorage.memoryStoreForTest = {};
  });

  tearDown(() {
    ApiClient.clientOverride = null;
    TokenStorage.memoryStoreForTest = null;
  });

  test('RulesProvider maps backend entity types and generates CSV', () {
    final provider = RulesProvider();
    expect(provider.isEnabled('AADHAAR_NUMBER'), isTrue);
    expect(provider.enabledBackendEntityTypesCsv, 'all');

    provider.toggle('aadhaar', false);
    expect(provider.isEnabled('AADHAAR_NUMBER'), isFalse);
    expect(provider.enabledBackendEntityTypesCsv.contains('AADHAAR_NUMBER'), isFalse);
    expect(provider.enabledBackendEntityTypesCsv.contains('PAN_NUMBER'), isTrue);
  });

  test('HealthService fetches health, entities, ML scoring health, and OCR status', () async {
    final visited = <String>[];
    ApiClient.clientOverride = MockClient((req) async {
      visited.add('${req.method} ${req.url.path}');
      switch (req.url.path) {
        case '/api/v3/health':
          return http.Response(
            jsonEncode({'status': 'ok', 'version': '3.4.0', 'features': {'auth': true}}),
            200,
          );
        case '/api/v3/entities':
          return http.Response(jsonEncode({'entity_types': ['PERSON', 'AADHAAR_NUMBER']}), 200);
        case '/api/v3/score-entities/health':
          return http.Response(
            jsonEncode({'available': true, 'provider': 'Groq', 'model': 'llama', 'message': 'ready'}),
            200,
          );
        case '/api/v3/ocr/status':
          return http.Response(
            jsonEncode({'tesseract_available': true, 'hindi_available': true, 'installed_languages': ['eng', 'hin'], 'note': 'ok'}),
            200,
          );
        default:
          return http.Response('Not found', 404);
      }
    });

    final health = await HealthService.fetchHealth();
    final entities = await HealthService.fetchSupportedEntities();
    final ml = await HealthService.fetchMlScoringHealth();
    final ocr = await HealthService.fetchOcrStatus();

    expect(health.isReady, isTrue);
    expect(health.version, '3.4.0');
    expect(entities, ['PERSON', 'AADHAAR_NUMBER']);
    expect(ml.available, isTrue);
    expect(ocr.hindiAvailable, isTrue);
    expect(visited, [
      'GET /api/v3/health',
      'GET /api/v3/entities',
      'GET /api/v3/score-entities/health',
      'GET /api/v3/ocr/status',
    ]);
  });

  test('RedactionService calls classify, score-entities, synthesize, and synthesize/preview', () async {
    final calls = <String>[];
    ApiClient.clientOverride = MockClient((req) async {
      calls.add('${req.method} ${req.url.path}');
      switch (req.url.path) {
        case '/api/v3/classify':
          return http.Response(
            jsonEncode({'document_type': 'kyc', 'confidence': 0.9, 'scores': {}, 'auto_template': 'builtin_kyc'}),
            200,
          );
        case '/api/v3/score-entities':
          final body = jsonDecode(req.body) as Map<String, dynamic>;
          expect((body['entities'] as List).length, 1);
          return http.Response(
            jsonEncode({
              'entities_in': 1,
              'entities_out': 1,
              'document_type': 'kyc',
              'model_used': 'llama',
              'entities': [
                {
                  'entity_type': 'PAN_NUMBER',
                  'text': 'ABCDE1234F',
                  'context': '',
                  'start': 4,
                  'end': 14,
                  'pipeline_score': 0.8,
                  'sensitivity_score': 0.95,
                  'final_score': 0.9,
                  'reasoning': 'PAN',
                  'should_redact': true,
                }
              ],
            }),
            200,
          );
        case '/api/v3/synthesize':
          return http.Response(
            jsonEncode({'synthesized_text': 'PAN ZZZZZ9999Z', 'substitutions': [], 'count': 1}),
            200,
          );
        case '/api/v3/synthesize/preview':
          return http.Response(jsonEncode({'examples': {'PERSON': 'Aarav Sharma'}}), 200);
        default:
          return http.Response('Not found', 404);
      }
    });

    final cls = await RedactionService.classify('PAN ABCDE1234F');
    final scored = await RedactionService.scoreEntities(
      entities: [DetectedEntity(start: 4, end: 14, entityType: 'PAN_NUMBER', score: 0.8)],
      documentText: 'PAN ABCDE1234F',
      documentType: cls.documentType,
    );
    final synth = await RedactionService.synthesize('PAN ABCDE1234F');
    final preview = await RedactionService.fetchSyntheticPreview();

    expect(cls.documentType, 'kyc');
    expect(scored.single.score, 0.9);
    expect(synth.synthesizedText, 'PAN ZZZZZ9999Z');
    expect(preview['PERSON'], 'Aarav Sharma');
    expect(calls, [
      'POST /api/v3/classify',
      'POST /api/v3/score-entities',
      'POST /api/v3/synthesize',
      'GET /api/v3/synthesize/preview',
    ]);
  });

  test('DocumentService sends multipart PDF and image requests with MIME types', () async {
    final dir = await Directory.systemTemp.createTemp('ciphera_doc_test');
    addTearDown(() => dir.delete(recursive: true));

    final pdfFile = File('${dir.path}/sample.pdf')..writeAsBytesSync(utf8.encode('%PDF-1.4'));
    final pngFile = File('${dir.path}/id.png')..writeAsBytesSync([137, 80, 78, 71]);

    final calls = <String>[];
    ApiClient.clientOverride = MockClient((req) async {
      calls.add('${req.method} ${req.url.path}');
      expect(req.headers['content-type'], contains('multipart/form-data; boundary='));
      switch (req.url.path) {
        case '/api/v3/analyze-pdf':
          return http.Response(
            jsonEncode({
              'page_count': 2,
              'full_text': 'Page1\nPage2 ABCDE1234F',
              'page_map': [],
              'entities': [
                {
                  'page': 2,
                  'start': 6,
                  'end': 16,
                  'global_start': 12,
                  'global_end': 22,
                  'entity_type': 'PAN_NUMBER',
                  'text': 'ABCDE1234F',
                  'score': 0.9,
                  'source': 'regex',
                }
              ],
              'entity_count': 1,
              'stats': {},
            }),
            200,
          );
        case '/api/v3/redact-pdf':
          return http.Response.bytes(
            Uint8List.fromList([1, 2, 3]),
            200,
            headers: {'x-ciphera-entities-found': '1', 'x-ciphera-pages-processed': '2'},
          );
        case '/api/v3/redact-image/download':
          expect(utf8.decode(req.bodyBytes, allowMalformed: true), contains('Content-Type: image/png'));
          return http.Response.bytes(Uint8List.fromList([4, 5, 6]), 200);
        case '/api/v3/ocr/analyze-hindi-document':
          return http.Response.bytes(
            utf8.encode(jsonEncode({
              'text': 'मेरा नाम',
              'entities': [],
              'language_info': {'mode': 'hindi'},
            })),
            200,
            headers: {'content-type': 'application/json; charset=utf-8'},
          );
        default:
          return http.Response('Not found', 404);
      }
    });

    final pdfAnalysis = await DocumentService.analyzePdf(filePath: pdfFile.path);
    final pdfRedacted = await DocumentService.redactPdf(filePath: pdfFile.path);
    final imgRedacted = await DocumentService.redactImageFacesDownload(imagePath: pngFile.path);
    final hindiOcr = await DocumentService.ocrAndAnalyzeHindiDocument(filePath: pngFile.path);

    expect(pdfAnalysis.entities.single.start, 12);
    expect(pdfRedacted.entitiesFound, 1);
    expect(imgRedacted, Uint8List.fromList([4, 5, 6]));
    expect(hindiOcr.text, 'मेरा नाम');
    expect(calls, [
      'POST /api/v3/analyze-pdf',
      'POST /api/v3/redact-pdf',
      'POST /api/v3/redact-image/download',
      'POST /api/v3/ocr/analyze-hindi-document',
    ]);
  });

  test('DashboardService handles audit logs, reports, and verification', () async {
    final calls = <String>[];
    ApiClient.clientOverride = MockClient((req) async {
      calls.add('${req.method} ${req.url.path}');
      switch (req.url.path) {
        case '/api/v3/audit/log':
          return http.Response(jsonEncode({'ok': true}), 200);
        case '/api/v3/audit/logs':
          return http.Response(
            jsonEncode({
              'logs': [
                {
                  'id': 'run_1',
                  'name': 'doc.pdf',
                  'size': '12 KB',
                  'date': '2026-12-09',
                  'status': 'Completed',
                  'entities_discovered': 3,
                  'rules_applied': ['PAN_NUMBER'],
                  'created_at': '2026-12-09T00:00:00Z',
                }
              ],
              'total': 1,
            }),
            200,
          );
        case '/api/v3/audit/report':
          return http.Response.bytes(
            Uint8List.fromList([9, 8, 7]),
            200,
            headers: {
              'x-ciphera-report-id': 'RPT-123',
              'x-ciphera-content-hash': 'abc123',
              'x-ciphera-prev-hash': 'GENESIS',
            },
          );
        case '/api/v3/audit/verify/abc123':
          return http.Response(
            jsonEncode({
              'verified': true,
              'report_id': 'RPT-123',
              'generated_at': '2026-12-09T00:00:00Z',
              'content_hash': 'abc123',
              'document_count': 1,
              'entity_count': 3,
              'report_title': 'Report',
            }),
            200,
          );
        case '/api/v3/audit/run_1':
          return http.Response(jsonEncode({'ok': true}), 200);
        default:
          return http.Response('Not found', 404);
      }
    });

    await TokenStorage.saveTokens(access: 'acc_1', refresh: 'ref_1');
    await DashboardService.logRun(name: 'doc.pdf', entitiesDiscovered: 3, rulesApplied: ['PAN_NUMBER']);
    final logs = await DashboardService.fetchLogs();
    final report = await DashboardService.generateReport(logs: logs);
    final verified = await DashboardService.verifyReportHash('abc123');
    await DashboardService.deleteLog('run_1');

    expect(logs.single.id, 'run_1');
    expect(report.reportId, 'RPT-123');
    expect(verified.verified, isTrue);
    expect(calls, [
      'POST /api/v3/audit/log',
      'GET /api/v3/audit/logs',
      'POST /api/v3/audit/report',
      'GET /api/v3/audit/verify/abc123',
      'DELETE /api/v3/audit/run_1',
    ]);
  });

  test('AuthService connects sessions, orgs/me, change-password, logout, and logout-all', () async {
    await TokenStorage.saveTokens(access: 'acc_1', refresh: 'ref_1');
    final calls = <String>[];
    ApiClient.clientOverride = MockClient((req) async {
      calls.add('${req.method} ${req.url.path}');
      expect(req.headers['Authorization'], 'Bearer acc_1');
      switch (req.url.path) {
        case '/api/v3/auth/sessions':
          return http.Response(
            jsonEncode({
              'sessions': [
                {
                  'session_id': 'ses_1',
                  'device_hint': 'Android',
                  'ip_address': '127.0.0.1',
                  'created_at': '2026-12-09',
                  'last_used_at': '2026-12-09',
                  'expires_at': '2026-12-16',
                }
              ]
            }),
            200,
          );
        case '/api/v3/orgs/me':
          return http.Response(
            jsonEncode({
              'org_id': 'org_1',
              'name': 'Ciphera Org',
              'slug': 'ciphera-org',
              'plan': 'pro',
              'member_count': 4,
              'your_role': 'org_admin',
            }),
            200,
          );
        case '/api/v3/auth/change-password':
          return http.Response(jsonEncode({'ok': true}), 200);
        case '/api/v3/auth/logout':
          return http.Response(jsonEncode({'ok': true}), 200);
        case '/api/v3/auth/logout-all':
          return http.Response(jsonEncode({'ok': true}), 200);
        default:
          return http.Response('Not found', 404);
      }
    });

    final sessions = await AuthService.fetchSessions();
    final org = await AuthService.fetchMyOrganisation();
    await AuthService.changePassword(currentPassword: 'old', newPassword: 'newpassword123');
    await AuthService.logout();
    await TokenStorage.saveTokens(access: 'acc_1', refresh: 'ref_1');
    await AuthService.logoutAll();

    expect(sessions.single.sessionId, 'ses_1');
    expect(org?.name, 'Ciphera Org');
    expect(await TokenStorage.getAccessToken(), isNull);
    expect(calls, [
      'GET /api/v3/auth/sessions',
      'GET /api/v3/orgs/me',
      'POST /api/v3/auth/change-password',
      'POST /api/v3/auth/logout',
      'POST /api/v3/auth/logout-all',
    ]);
  });
}
