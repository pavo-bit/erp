import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Session secrets are stored strictly in Android encrypted storage.
/// Plaintext passwords are never persisted.
class SecureStorageService {
  static const FlutterSecureStorage _storage = FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
  );

  static const _accessKey = 'ssvm_staff_access_token';
  static const _refreshKey = 'ssvm_staff_refresh_token';
  static const _csrfKey = 'ssvm_staff_csrf_token';
  static const _userKey = 'ssvm_staff_profile';

  static Future<void> saveSessionTokens({String? accessToken, String? refreshToken}) async {
    if (accessToken != null && accessToken.isNotEmpty) {
      await _storage.write(key: _accessKey, value: accessToken);
    }
    if (refreshToken != null && refreshToken.isNotEmpty) {
      await _storage.write(key: _refreshKey, value: refreshToken);
    }
  }

  static Future<String?> getAccessToken() => _storage.read(key: _accessKey);
  static Future<String?> getRefreshToken() => _storage.read(key: _refreshKey);

  static Future<void> saveCsrfToken(String token) => _storage.write(key: _csrfKey, value: token);
  static Future<String?> getCsrfToken() => _storage.read(key: _csrfKey);

  static Future<void> saveUser(Map<String, dynamic> user) =>
      _storage.write(key: _userKey, value: jsonEncode(user));

  static Future<Map<String, dynamic>?> getUser() async {
    final raw = await _storage.read(key: _userKey);
    if (raw == null || raw.isEmpty) return null;
    try {
      return Map<String, dynamic>.from(jsonDecode(raw) as Map);
    } catch (_) {
      return null;
    }
  }

  static Future<void> clearSession() async {
    await _storage.delete(key: _accessKey);
    await _storage.delete(key: _refreshKey);
    await _storage.delete(key: _csrfKey);
    await _storage.delete(key: _userKey);
  }
}
