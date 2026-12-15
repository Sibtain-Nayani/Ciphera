import 'dart:typed_data';
import '../models/dashboard_stats.dart';
import 'api_client.dart';

class AuditReportPdf {
  final Uint8List bytes;
  final String reportId;
  final String contentHash;
  final String prevHash;

  AuditReportPdf({
    required this.bytes,
    required this.reportId,
    required this.contentHash,
    required this.prevHash,
  });
}

class AuditReportVerification {
  final bool verified;
  final String reportId;
  final String generatedAt;
  final String contentHash;
  final int documentCount;
  final int entityCount;
  final String reportTitle;

  AuditReportVerification({
    required this.verified,
    required this.reportId,
    required this.generatedAt,
    required this.contentHash,
    required this.documentCount,
    required this.entityCount,
    required this.reportTitle,
  });

  factory AuditReportVerification.fromJson(Map<String, dynamic> json) {
    return AuditReportVerification(
      verified: json['verified'] == true,
      reportId: json['report_id']?.toString() ?? '',
      generatedAt: json['generated_at']?.toString() ?? '',
      contentHash: json['content_hash']?.toString() ?? '',
      documentCount: (json['document_count'] as num?)?.toInt() ?? 0,
      entityCount: (json['entity_count'] as num?)?.toInt() ?? 0,
      reportTitle: json['report_title']?.toString() ?? '',
    );
  }
}

class DashboardService {
  static Future<DashboardStats> fetchStats({String sessionId = 'default'}) async {
    final data = await ApiClient.get(
      '/api/v3/audit/stats',
      queryParameters: {'session_id': sessionId},
      auth: true,
    );
    return DashboardStats.fromJson(data);
  }

  static Future<Map<String, dynamic>> fetchMetrics({String sessionId = 'default'}) async {
    return ApiClient.get(
      '/api/v3/audit/metrics',
      queryParameters: {'session_id': sessionId},
      auth: true,
    );
  }

  static Future<List<AuditLogItem>> fetchLogs({
    String sessionId = 'default',
    int limit = 50,
    int offset = 0,
  }) async {
    final data = await ApiClient.get(
      '/api/v3/audit/logs',
      queryParameters: {
        'session_id': sessionId,
        'limit': limit.toString(),
        'offset': offset.toString(),
      },
      auth: true,
    );
    final raw = data['logs'] as List<dynamic>? ?? const [];
    return raw.whereType<Map<String, dynamic>>().map(AuditLogItem.fromJson).toList();
  }

  static Future<void> logRun({
    required String name,
    required int entitiesDiscovered,
    required List<String> rulesApplied,
    String size = 'Text',
    String status = 'Completed',
    String sessionId = 'default',
  }) async {
    final now = DateTime.now().toUtc();
    final id = 'mob_${now.microsecondsSinceEpoch}';
    final date = '${now.year}-${now.month.toString().padLeft(2, '0')}-${now.day.toString().padLeft(2, '0')}';
    await ApiClient.post(
      '/api/v3/audit/log',
      {
        'id': id,
        'name': name,
        'size': size,
        'date': date,
        'status': status,
        'entities_discovered': entitiesDiscovered,
        'rules_applied': rulesApplied,
        'session_id': sessionId,
      },
      auth: true,
    );
  }

  static Future<void> deleteLog(String runId) async {
    await ApiClient.delete('/api/v3/audit/$runId', auth: true);
  }

  static Future<void> clearAllLogs({String sessionId = 'default'}) async {
    await ApiClient.delete(
      '/api/v3/audit/clear/all',
      queryParameters: {'session_id': sessionId},
      auth: true,
    );
  }

  static Future<AuditReportPdf> generateReport({
    String sessionId = 'default',
    String reportTitle = 'Ciphera Mobile Audit Report',
    bool includeRawLog = true,
    List<AuditLogItem>? logs,
  }) async {
    final resp = await ApiClient.postBytes(
      '/api/v3/audit/report',
      {
        'session_id': sessionId,
        'report_title': reportTitle,
        'include_raw_log': includeRawLog,
        if (logs != null) 'logs': logs.map((l) => l.toJson()).toList(),
      },
      auth: true,
    );
    return AuditReportPdf(
      bytes: resp.bytes,
      reportId: resp.headers['x-ciphera-report-id'] ?? '',
      contentHash: resp.headers['x-ciphera-content-hash'] ?? '',
      prevHash: resp.headers['x-ciphera-prev-hash'] ?? '',
    );
  }

  static Future<List<AuditReportRecord>> fetchReportHistory({String sessionId = 'default'}) async {
    final data = await ApiClient.get(
      '/api/v3/audit/report/history',
      queryParameters: {'session_id': sessionId},
      auth: true,
    );
    final raw = data['reports'] as List<dynamic>? ?? const [];
    return raw.whereType<Map<String, dynamic>>().map(AuditReportRecord.fromJson).toList();
  }

  static Future<AuditReportVerification> verifyReportHash(String contentHash) async {
    final data = await ApiClient.get('/api/v3/audit/verify/$contentHash', auth: true);
    return AuditReportVerification.fromJson(data);
  }
}