class DetectedEntity {
  final int start;
  final int end;
  final String entityType;
  final double score;
  final String text;
  final String context;
  final String source;

  DetectedEntity({
    required this.start,
    required this.end,
    required this.entityType,
    required this.score,
    this.text = '',
    this.context = '',
    this.source = 'pipeline',
  });

  factory DetectedEntity.fromJson(Map<String, dynamic> json) {
    return DetectedEntity(
      start: json['start'] as int,
      end: json['end'] as int,
      entityType: (json['entity_type'] ?? json['type'] ?? 'unknown').toString(),
      score: (json['score'] as num?)?.toDouble() ?? 0.0,
      text: json['text']?.toString() ?? '',
      context: json['context']?.toString() ?? '',
      source: json['source']?.toString() ?? 'pipeline',
    );
  }

  DetectedEntity copyWith({double? score}) {
    return DetectedEntity(
      start: start,
      end: end,
      entityType: entityType,
      score: score ?? this.score,
      text: text,
      context: context,
      source: source,
    );
  }

  Map<String, dynamic> toScorePayload(String fullText) {
    final safeStart = start.clamp(0, fullText.length);
    final safeEnd = end.clamp(safeStart, fullText.length);
    final resolvedText = text.isNotEmpty ? text : fullText.substring(safeStart, safeEnd);
    return {
      'entity_type': entityType,
      'text': resolvedText,
      'context': context,
      'start': start,
      'end': end,
      'score': score,
      'source': source,
    };
  }
}