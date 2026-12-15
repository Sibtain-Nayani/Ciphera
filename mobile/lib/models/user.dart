class CipheraUser {
  final String userId;
  final String email;
  final String fullName;
  final String plan;
  final String? orgId;
  final String? role;
  final bool isGuest;

  CipheraUser({
    required this.userId,
    required this.email,
    required this.fullName,
    this.plan = 'free',
    this.orgId,
    this.role,
    this.isGuest = false,
  });

  factory CipheraUser.fromJson(Map<String, dynamic> json) {
    return CipheraUser(
      userId: json['user_id']?.toString() ?? json['id']?.toString() ?? '',
      email: json['email'] ?? '',
      fullName: json['full_name'] ?? '',
      plan: json['plan']?.toString() ?? 'free',
      orgId: json['org_id']?.toString(),
      role: json['role']?.toString(),
      isGuest: false,
    );
  }

  factory CipheraUser.guest() {
    final id = 'guest_${DateTime.now().millisecondsSinceEpoch}';
    return CipheraUser(userId: id, email: '', fullName: 'Guest', plan: 'guest', isGuest: true);
  }
}

class AuthSessionInfo {
  final String sessionId;
  final String? deviceHint;
  final String? ipAddress;
  final String createdAt;
  final String lastUsedAt;
  final String expiresAt;

  AuthSessionInfo({
    required this.sessionId,
    this.deviceHint,
    this.ipAddress,
    required this.createdAt,
    required this.lastUsedAt,
    required this.expiresAt,
  });

  factory AuthSessionInfo.fromJson(Map<String, dynamic> json) {
    return AuthSessionInfo(
      sessionId: json['session_id']?.toString() ?? '',
      deviceHint: json['device_hint']?.toString(),
      ipAddress: json['ip_address']?.toString(),
      createdAt: json['created_at']?.toString() ?? '',
      lastUsedAt: json['last_used_at']?.toString() ?? '',
      expiresAt: json['expires_at']?.toString() ?? '',
    );
  }
}

class OrganisationInfo {
  final String orgId;
  final String name;
  final String slug;
  final String plan;
  final int memberCount;
  final String yourRole;

  OrganisationInfo({
    required this.orgId,
    required this.name,
    required this.slug,
    required this.plan,
    required this.memberCount,
    required this.yourRole,
  });

  factory OrganisationInfo.fromJson(Map<String, dynamic> json) {
    return OrganisationInfo(
      orgId: json['org_id']?.toString() ?? '',
      name: json['name']?.toString() ?? '',
      slug: json['slug']?.toString() ?? '',
      plan: json['plan']?.toString() ?? 'free',
      memberCount: (json['member_count'] as num?)?.toInt() ?? 1,
      yourRole: json['your_role']?.toString() ?? 'user',
    );
  }
}