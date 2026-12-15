import '../models/entity.dart';
import 'api_client.dart';
import 'language_service.dart';

class DocumentClassification {
  final String documentType;
  final double confidence;
  final String autoTemplate;

  DocumentClassification({
    required this.documentType,
    required this.confidence,
    required this.autoTemplate,
  });

  factory DocumentClassification.fromJson(Map<String, dynamic> json) {
    return DocumentClassification(
      documentType: json['document_type']?.toString() ?? 'unknown',
      confidence: (json['confidence'] as num?)?.toDouble() ?? 0.0,
      autoTemplate: json['auto_template']?.toString() ?? '',
    );
  }
}

class SynthesizeResult {
  final String synthesizedText;
  final int count;

  SynthesizeResult({required this.synthesizedText, required this.count});

  factory SynthesizeResult.fromJson(Map<String, dynamic> json) {
    return SynthesizeResult(
      synthesizedText: json['synthesized_text']?.toString() ?? '',
      count: (json['count'] as num?)?.toInt() ?? 0,
    );
  }
}

class RedactionService {
  static Future<List<DetectedEntity>> analyze(
    String text, {
    double threshold = 0.5,
    LanguageMode? languageMode,
  }) async {
    if (text.trim().isEmpty) return [];

    final mode = languageMode ?? await LanguageService.detect(text);
    String endpoint;
    switch (mode) {
      case LanguageMode.hindi:
        endpoint = '/api/v3/analyze-hindi';
        break;
      case LanguageMode.mixed:
        endpoint = '/api/v3/analyze-mixed';
        break;
      case LanguageMode.english:
        endpoint = '/api/v3/analyze';
        break;
    }

    final data = await ApiClient.post(endpoint, {
      'text': text,
      'threshold': threshold,
    });
    final rawEntities = (data['entities'] as List<dynamic>?) ?? [];
    return rawEntities.map((e) => DetectedEntity.fromJson(e as Map<String, dynamic>)).toList();
  }

  static Future<DocumentClassification> classify(
    String text, {
    String filename = '',
  }) async {
    if (text.trim().isEmpty) {
      return DocumentClassification(documentType: 'unknown', confidence: 0.0, autoTemplate: '');
    }
    final data = await ApiClient.post('/api/v3/classify', {
      'text': text,
      'filename': filename,
    });
    return DocumentClassification.fromJson(data);
  }

  static Future<List<DetectedEntity>> scoreEntities({
    required List<DetectedEntity> entities,
    required String documentText,
    String documentType = 'unknown',
    double threshold = 0.45,
  }) async {
    if (entities.isEmpty) return [];
    final safeText = documentText.length > 50000 ? documentText.substring(0, 50000) : documentText;
    final payload = {
      'entities': entities.map((e) => e.toScorePayload(safeText)).toList(),
      'document_text': safeText,
      'document_type': documentType,
      'threshold': threshold,
    };
    final data = await ApiClient.post('/api/v3/score-entities', payload);
    final rawScored = data['entities'] as List<dynamic>? ?? const [];
    final result = <DetectedEntity>[];
    for (final item in rawScored.whereType<Map<String, dynamic>>()) {
      if (item['should_redact'] == false) continue;
      result.add(DetectedEntity(
        start: item['start'] as int,
        end: item['end'] as int,
        entityType: item['entity_type']?.toString() ?? 'unknown',
        score: (item['final_score'] as num?)?.toDouble() ?? 0.5,
        text: item['text']?.toString() ?? '',
        context: item['context']?.toString() ?? '',
        source: 'ml_scoring',
      ));
    }
    return result;
  }

  static Future<SynthesizeResult> synthesize(
    String text, {
    double threshold = 0.5,
  }) async {
    if (text.trim().isEmpty) return SynthesizeResult(synthesizedText: text, count: 0);
    final data = await ApiClient.post('/api/v3/synthesize', {
      'text': text,
      'threshold': threshold,
    });
    return SynthesizeResult.fromJson(data);
  }

  static Future<Map<String, String>> fetchSyntheticPreview() async {
    final data = await ApiClient.get('/api/v3/synthesize/preview');
    final raw = data['examples'] as Map<String, dynamic>? ?? const {};
    return raw.map((k, v) => MapEntry(k, v.toString()));
  }
}