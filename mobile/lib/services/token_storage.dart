import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class TokenStorage {
  @visibleForTesting
  static Map<String, String>? memoryStoreForTest;

  static const _storage = FlutterSecureStorage();
  static const _accessKey = 'ciphera_access_token';
  static const _refreshKey = 'ciphera_refresh_token';
  static const _guestKey = 'ciphera_guest_flag';

  static Future<void> _write(String key, String value) async {
    if (memoryStoreForTest != null) {
      memoryStoreForTest![key] = value;
      return;
    }
    await _storage.write(key: key, value: value);
  }

  static Future<String?> _read(String key) async {
    if (memoryStoreForTest != null) return memoryStoreForTest![key];
    return _storage.read(key: key);
  }

  static Future<void> _delete(String key) async {
    if (memoryStoreForTest != null) {
      memoryStoreForTest!.remove(key);
      return;
    }
    await _storage.delete(key: key);
  }

  static Future<void> saveTokens({required String access, required String refresh}) async {
    await _write(_accessKey, access);
    await _write(_refreshKey, refresh);
    await _delete(_guestKey);
  }

  static Future<String?> getAccessToken() => _read(_accessKey);
  static Future<String?> getRefreshToken() => _read(_refreshKey);

  static Future<void> setGuest(bool value) async {
    if (value) {
      await _write(_guestKey, '1');
    } else {
      await _delete(_guestKey);
    }
  }

  static Future<bool> isGuest() async {
    final v = await _read(_guestKey);
    return v == '1';
  }

  static Future<void> clearAll() async {
    if (memoryStoreForTest != null) {
      memoryStoreForTest!.clear();
      return;
    }
    await _storage.deleteAll();
  }
}