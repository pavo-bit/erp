import 'dart:convert';
import 'package:shared_preferences/shared_preferences.dart';

/// Secure Storage Service for Tokens, Sessions, and Selected Child
class StorageService {
  static const String _keyToken = 'ssvm_auth_token';
  static const String _keyUser = 'ssvm_parent_user';
  static const String _keySelectedStudentId = 'ssvm_selected_student_id';

  // Token management
  static Future<void> saveToken(String token) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_keyToken, token);
  }

  static Future<String?> getToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_keyToken);
  }

  // User details persistence
  static Future<void> saveUser(Map<String, dynamic> userJson) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_keyUser, jsonEncode(userJson));
  }

  static Future<Map<String, dynamic>?> getUser() async {
    final prefs = await SharedPreferences.getInstance();
    final str = prefs.getString(_keyUser);
    if (str == null || str.isEmpty) return null;
    try {
      return jsonDecode(str) as Map<String, dynamic>;
    } catch (_) {
      return null;
    }
  }

  // Selected child persistence
  static Future<void> saveSelectedStudentId(String studentId) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_keySelectedStudentId, studentId);
  }

  static Future<String?> getSelectedStudentId() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_keySelectedStudentId);
  }

  // Clear session on logout
  static Future<void> clearSession() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_keyToken);
    await prefs.remove(_keyUser);
    await prefs.remove(_keySelectedStudentId);
  }
}
