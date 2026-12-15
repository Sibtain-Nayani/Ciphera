class EntityBreakdownItem {
  final String type;
  final int count;

  EntityBreakdownItem({required this.type, required this.count});

  factory EntityBreakdownItem.fromJson(Map<String, dynamic> json) {
    return EntityBreakdownItem(
      type: json['type']?.toString() ?? 'UNKNOWN',
      count: (json['count'] as num?)?.toInt() ?? 0,
    );
  }
}

class DashboardStats {
  final int documentsSecured;
  final int entitiesMasked;
  final double successRate;
  final String topEntityType;
  final List<EntityBreakdownItem> entityBreakdown;

  DashboardStats({
    required this.documentsSecured,
    required this.entitiesMasked,
    this.successRate = 0.0,
    this.topEntityType = 'N/A',
    this.entityBreakdown = const [],
  });

  factory DashboardStats.fromJson(Map<String, dynamic> json) {
    int readInt(List<String> keys) {
      for (final k in keys) {
        final v = json[k];
        if (v is int) return v;
        if (v is num) return v.toInt();
      }
      return 0;
    }

    final breakdownRaw = json['entity_breakdown'] as List<dynamic>? ?? const [];

    return DashboardStats(
      documentsSecured: readInt(['documents_secured', 'total_documents', 'documents', 'doc_count']),
      entitiesMasked: readInt(['entities_masked', 'total_entities', 'entities', 'entity_count']),
      successRate: (json['success_rate'] as num?)?.toDouble() ?? 0.0,
      topEntityType: json['top_entity_type']?.toString() ?? 'N/A',
      entityBreakdown: breakdownRaw
          .whereType<Map<String, dynamic>>()
          .map(EntityBreakdownItem.fromJson)
          .toList(),
    );
  }
}

class AuditLogItem {
  final String id;
  final String name;
  final String size;
  final String date;
  final String status;
  final int entitiesDiscovered;
  final List<String> rulesApplied;
  final String createdAt;

  AuditLogItem({
    required this.id,
    required this.name,
    required this.size,
    required this.date,
    required this.status,
    required this.entitiesDiscovered,
    required this.rulesApplied,
    required this.createdAt,
  });

  factory AuditLogItem.fromJson(Map<String, dynamic> json) {
    final rules = (json['rules_applied'] as List<dynamic>? ?? const [])
        .map((e) => e.toString())
        .toList();
    return AuditLogItem(
      id: json['id']?.toString() ?? '',
      name: json['name']?.toString() ?? 'Untitled',
      size: json['size']?.toString() ?? 'Unknown',
      date: json['date']?.toString() ?? '',
      status: json['status']?.toString() ?? 'Completed',
      entitiesDiscovered: (json['entities_discovered'] as num?)?.toInt() ?? 0,
      rulesApplied: rules,
      createdAt: json['created_at']?.toString() ?? '',
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'name': name,
        'size': size,
        'date': date,
        'status': status,
        'entities_discovered': entitiesDiscovered,
        'rules_applied': rulesApplied,
      };
}

class AuditReportRecord {
  final String reportId;
  final String generatedAt;
  final String contentHash;
  final String prevHash;
  final int documentCount;
  final int entityCount;
  final String reportTitle;

  AuditReportRecord({
    required this.reportId,
    required this.generatedAt,
    required this.contentHash,
    required this.prevHash,
    required this.documentCount,
    required this.entityCount,
    required this.reportTitle,
  });

  factory AuditReportRecord.fromJson(Map<String, dynamic> json) {
    return AuditReportRecord(
      reportId: json['report_id']?.toString() ?? '',
      generatedAt: json['generated_at']?.toString() ?? '',
      contentHash: json['content_hash']?.toString() ?? '',
      prevHash: json['prev_hash']?.toString() ?? '',
      documentCount: (json['document_count'] as num?)?.toInt() ?? 0,
      entityCount: (json['entity_count'] as num?)?.toInt() ?? 0,
      reportTitle: json['report_title']?.toString() ?? 'Audit Report',
    );
  }
}