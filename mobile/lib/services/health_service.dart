import 'api_client.dart';

class BackendHealth {
  final String status;
  final String version;
  final Map<String, bool> features;

  BackendHealth({
    required this.status,
    required this.version,
    required this.features,
  });

  bool get isReady => status == 'ok';

  factory BackendHealth.fromJson(Map<String, dynamic> json) {
    final rawFeatures = json['features'] as Map<String, dynamic>? ?? const {};
    return BackendHealth(
      status: json['status']?.toString() ?? 'unknown',
      version: json['version']?.toString() ?? 'unknown',
      features: rawFeatures.map((k, v) => MapEntry(k, v == true)),
    );
  }
}

class MlScoringHealth {
  final bool available;
  final String provider;
  final String model;
  final String message;

  MlScoringHealth({
    required this.available,
    required this.provider,
    required this.model,
    required this.message,
  });

  factory MlScoringHealth.fromJson(Map<String, dynamic> json) {
    return MlScoringHealth(
      available: json['available'] == true,
      provider: json['provider']?.toString() ?? '',
      model: json['model']?.toString() ?? '',
      message: json['message']?.toString() ?? '',
    );
  }
}

class OcrCapabilities {
  final bool tesseractAvailable;
  final bool hindiAvailable;
  final List<String> installedLanguages;
  final String note;

  OcrCapabilities({
    required this.tesseractAvailable,
    required this.hindiAvailable,
    required this.installedLanguages,
    required this.note,
  });

  factory OcrCapabilities.fromJson(Map<String, dynamic> json) {
    final langs = (json['installed_languages'] as List<dynamic>? ?? const [])
        .map((e) => e.toString())
        .toList();
    return OcrCapabilities(
      tesseractAvailable: json['tesseract_available'] == true,
      hindiAvailable: json['hindi_available'] == true,
      installedLanguages: langs,
      note: json['note']?.toString() ?? '',
    );
  }
}

class HealthService {
  static Future<BackendHealth> fetchHealth() async {
    final data = await ApiClient.get('/api/v3/health');
    return BackendHealth.fromJson(data);
  }

  static Future<List<String>> fetchSupportedEntities() async {
    final data = await ApiClient.get('/api/v3/entities');
    final list = data['entity_types'] as List<dynamic>? ?? const [];
    return list.map((e) => e.toString()).toList();
  }

  static Future<MlScoringHealth> fetchMlScoringHealth() async {
    final data = await ApiClient.get('/api/v3/score-entities/health');
    return MlScoringHealth.fromJson(data);
  }

  static Future<OcrCapabilities> fetchOcrStatus() async {
    final data = await ApiClient.get('/api/v3/ocr/status');
    return OcrCapabilities.fromJson(data);
  }
}
