import '../models/user.dart';
import 'api_client.dart';
import 'token_storage.dart';

class AuthService {
  static Future<CipheraUser> register({
    required String email,
    required String password,
    required String fullName,
  }) async {
    final data = await ApiClient.post('/api/v3/auth/register', {
      'email': email,
      'password': password,
      'full_name': fullName,
    });
    await TokenStorage.saveTokens(access: data['access_token'], refresh: data['refresh_token']);
    return fetchCurrentUser();
  }

  static Future<CipheraUser> login({required String email, required String password}) async {
    final data = await ApiClient.post('/api/v3/auth/login', {'email': email, 'password': password});
    await TokenStorage.saveTokens(access: data['access_token'], refresh: data['refresh_token']);
    return fetchCurrentUser();
  }

  static Future<CipheraUser> fetchCurrentUser() async {
    final data = await ApiClient.get('/api/v3/auth/me', auth: true);
    return CipheraUser.fromJson(data);
  }

  static Future<List<AuthSessionInfo>> fetchSessions() async {
    final data = await ApiClient.get('/api/v3/auth/sessions', auth: true);
    final raw = data['sessions'] as List<dynamic>? ?? const [];
    return raw.whereType<Map<String, dynamic>>().map(AuthSessionInfo.fromJson).toList();
  }

  static Future<void> changePassword({
    required String currentPassword,
    required String newPassword,
  }) async {
    await ApiClient.post(
      '/api/v3/auth/change-password',
      {
        'current_password': currentPassword,
        'new_password': newPassword,
      },
      auth: true,
    );
  }

  static Future<OrganisationInfo?> fetchMyOrganisation() async {
    try {
      final data = await ApiClient.get('/api/v3/orgs/me', auth: true);
      return OrganisationInfo.fromJson(data);
    } on ApiException catch (e) {
      if (e.statusCode == 404) return null;
      rethrow;
    }
  }

  // Guest mode mirrors the web app: no backend account, purely local state.
  static Future<CipheraUser> continueAsGuest() async {
    await TokenStorage.setGuest(true);
    return CipheraUser.guest();
  }

  static Future<void> logout() async {
    try {
      final refreshToken = await TokenStorage.getRefreshToken();
      final accessToken = await TokenStorage.getAccessToken();
      if (refreshToken != null && accessToken != null) {
        await ApiClient.post('/api/v3/auth/logout', {'refresh_token': refreshToken}, auth: true);
      }
    } catch (_) {
      // Always clear local credentials even if server session already expired or offline.
    } finally {
      await TokenStorage.clearAll();
    }
  }

  static Future<void> logoutAll() async {
    try {
      await ApiClient.post('/api/v3/auth/logout-all', {}, auth: true);
    } finally {
      await TokenStorage.clearAll();
    }
  }
}