import 'dart:typed_data';
import '../models/entity.dart';
import 'api_client.dart';
import 'language_service.dart';

class PdfAnalysisResult {
  final int pageCount;
  final String fullText;
  final List<DetectedEntity> entities;

  PdfAnalysisResult({
    required this.pageCount,
    required this.fullText,
    required this.entities,
  });

  factory PdfAnalysisResult.fromJson(Map<String, dynamic> json) {
    final rawEntities = json['entities'] as List<dynamic>? ?? const [];
    final entities = rawEntities.whereType<Map<String, dynamic>>().map((e) {
      return DetectedEntity(
        start: (e['global_start'] ?? e['start']) as int,
        end: (e['global_end'] ?? e['end']) as int,
        entityType: (e['entity_type'] ?? 'unknown').toString(),
        score: (e['score'] as num?)?.toDouble() ?? 0.0,
        text: e['text']?.toString() ?? '',
        source: e['source']?.toString() ?? 'pdf',
      );
    }).toList();

    return PdfAnalysisResult(
      pageCount: (json['page_count'] as num?)?.toInt() ?? 0,
      fullText: json['full_text']?.toString() ?? '',
      entities: entities,
    );
  }
}

class PdfRedactionFile {
  final Uint8List bytes;
  final int entitiesFound;
  final int pagesProcessed;

  PdfRedactionFile({
    required this.bytes,
    required this.entitiesFound,
    required this.pagesProcessed,
  });
}

class FaceRedactionResult {
  final int faceCount;
  final String redactedB64;
  final String mode;
  final String detector;

  FaceRedactionResult({
    required this.faceCount,
    required this.redactedB64,
    required this.mode,
    required this.detector,
  });

  factory FaceRedactionResult.fromJson(Map<String, dynamic> json) {
    return FaceRedactionResult(
      faceCount: (json['face_count'] as num?)?.toInt() ?? 0,
      redactedB64: json['redacted_b64']?.toString() ?? '',
      mode: json['mode']?.toString() ?? 'blur',
      detector: json['detector']?.toString() ?? '',
    );
  }
}

class ServerOcrResult {
  final String text;
  final int charCount;
  final String language;
  final int? pageCount;
  final double? avgConfidence;

  ServerOcrResult({
    required this.text,
    required this.charCount,
    required this.language,
    this.pageCount,
    this.avgConfidence,
  });

  factory ServerOcrResult.fromJson(Map<String, dynamic> json) {
    return ServerOcrResult(
      text: json['text']?.toString() ?? '',
      charCount: (json['char_count'] as num?)?.toInt() ?? 0,
      language: json['language']?.toString() ?? 'mixed',
      pageCount: (json['page_count'] as num?)?.toInt(),
      avgConfidence: (json['avg_confidence'] as num?)?.toDouble(),
    );
  }
}

class HindiDocumentResult {
  final String text;
  final List<DetectedEntity> entities;
  final LanguageMode languageMode;

  HindiDocumentResult({
    required this.text,
    required this.entities,
    required this.languageMode,
  });

  factory HindiDocumentResult.fromJson(Map<String, dynamic> json) {
    final rawEntities = json['entities'] as List<dynamic>? ?? const [];
    final langInfo = json['language_info'] as Map<String, dynamic>? ?? const {};
    final modeStr = (langInfo['mode'] ?? 'mixed').toString().toLowerCase();
    final mode = switch (modeStr) {
      'hindi' => LanguageMode.hindi,
      'english' => LanguageMode.english,
      _ => LanguageMode.mixed,
    };

    return HindiDocumentResult(
      text: json['text']?.toString() ?? '',
      entities: rawEntities
          .whereType<Map<String, dynamic>>()
          .map(DetectedEntity.fromJson)
          .toList(),
      languageMode: mode,
    );
  }
}

class DocumentService {
  static Future<PdfAnalysisResult> analyzePdf({
    required String filePath,
    double threshold = 0.5,
    String pages = 'all',
  }) async {
    final data = await ApiClient.postMultipart(
      '/api/v3/analyze-pdf',
      filePath: filePath,
      fields: {
        'threshold': threshold.toStringAsFixed(2),
        'pages': pages,
      },
    );
    return PdfAnalysisResult.fromJson(data);
  }

  static Future<PdfRedactionFile> redactPdf({
    required String filePath,
    double threshold = 0.5,
    String pages = 'all',
    String entityTypes = 'all',
  }) async {
    final resp = await ApiClient.postMultipartBytes(
      '/api/v3/redact-pdf',
      filePath: filePath,
      fields: {
        'threshold': threshold.toStringAsFixed(2),
        'pages': pages,
        'entity_types': entityTypes,
      },
    );
    final entitiesFound = int.tryParse(resp.headers['x-ciphera-entities-found'] ?? '') ?? 0;
    final pagesProcessed = int.tryParse(resp.headers['x-ciphera-pages-processed'] ?? '') ?? 0;
    return PdfRedactionFile(
      bytes: resp.bytes,
      entitiesFound: entitiesFound,
      pagesProcessed: pagesProcessed,
    );
  }

  static Future<FaceRedactionResult> redactImageFaces({
    required String imagePath,
    String mode = 'blur',
    String sensitivity = 'medium',
    bool returnB64 = true,
  }) async {
    final data = await ApiClient.postMultipart(
      '/api/v3/redact-image',
      filePath: imagePath,
      fields: {
        'mode': mode,
        'sensitivity': sensitivity,
        'return_b64': returnB64.toString(),
      },
    );
    return FaceRedactionResult.fromJson(data);
  }

  static Future<Uint8List> redactImageFacesDownload({
    required String imagePath,
    String mode = 'blur',
    String sensitivity = 'medium',
  }) async {
    final resp = await ApiClient.postMultipartBytes(
      '/api/v3/redact-image/download',
      filePath: imagePath,
      fields: {
        'mode': mode,
        'sensitivity': sensitivity,
      },
    );
    return resp.bytes;
  }

  static Future<ServerOcrResult> ocrImageHindi({
    required String imagePath,
    String language = 'mixed',
  }) async {
    final data = await ApiClient.postMultipart(
      '/api/v3/ocr/image-hindi',
      filePath: imagePath,
      fields: {'language': language},
    );
    return ServerOcrResult.fromJson(data);
  }

  static Future<ServerOcrResult> ocrPdfHindi({
    required String pdfPath,
    String language = 'mixed',
  }) async {
    final data = await ApiClient.postMultipart(
      '/api/v3/ocr/pdf-hindi',
      filePath: pdfPath,
      fields: {'language': language},
    );
    return ServerOcrResult.fromJson(data);
  }

  static Future<HindiDocumentResult> ocrAndAnalyzeHindiDocument({
    required String filePath,
    String language = 'mixed',
    double threshold = 0.48,
  }) async {
    final data = await ApiClient.postMultipart(
      '/api/v3/ocr/analyze-hindi-document',
      filePath: filePath,
      fields: {
        'language': language,
        'threshold': threshold.toStringAsFixed(2),
      },
    );
    return HindiDocumentResult.fromJson(data);
  }
}
