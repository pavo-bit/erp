import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Session secrets are kept in Android encrypted storage, never SharedPreferences.
class StorageService {
  static const FlutterSecureStorage _storage = FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
  );
  static const _accessKey = 'ssvm_school_access_token';
  static const _refreshKey = 'ssvm_school_refresh_token';
  static const _userKey = 'ssvm_parent_profile';
  static const _childKey = 'ssvm_selected_child';

  static Future<void> saveSessionCookies({String? accessToken, String? refreshToken}) async {
    if (accessToken != null && accessToken.isNotEmpty) {
      await _storage.write(key: _accessKey, value: accessToken);
    }
    if (refreshToken != null && refreshToken.isNotEmpty) {
      await _storage.write(key: _refreshKey, value: refreshToken);
    }
  }

  static Future<String?> getAccessToken() => _storage.read(key: _accessKey);
  static Future<String?> getRefreshToken() => _storage.read(key: _refreshKey);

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

  static Future<void> saveSelectedStudentId(String id) =>
      _storage.write(key: _childKey, value: id);
  static Future<String?> getSelectedStudentId() => _storage.read(key: _childKey);

  static Future<void> clearSession() async {
    await _storage.delete(key: _accessKey);
    await _storage.delete(key: _refreshKey);
    await _storage.delete(key: _userKey);
    await _storage.delete(key: _childKey);
  }
}
