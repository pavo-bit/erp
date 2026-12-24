import 'dart:ui';
import 'package:dio/dio.dart';
import '../config/api_config.dart';
import '../core/storage/secure_storage_service.dart';

class ApiException implements Exception {
  final String message;
  final int? statusCode;
  final String? code;
  const ApiException(this.message, {this.statusCode, this.code});

  @override
  String toString() => message;
}

/// Shared Dio API client for the SSVM Staff Android Application.
/// Uses audience-scoped school tokens stored in Android encrypted storage.
class ApiClient {
  static final Dio _dio = Dio(
    BaseOptions(
      baseUrl: ApiConfig.baseUrl,
      connectTimeout: ApiConfig.connectTimeout,
      receiveTimeout: ApiConfig.receiveTimeout,
      headers: const {'Accept': 'application/json'},
      contentType: Headers.jsonContentType,
    ),
  );

  static VoidCallback? onSessionExpired;
  static Future<bool>? _refreshFuture;

  static Map<String, dynamic> _asMap(dynamic value) {
    if (value is Map<String, dynamic>) return value;
    if (value is Map) return Map<String, dynamic>.from(value);
    return <String, dynamic>{};
  }

  static String _extractMessage(dynamic body, [String fallback = 'Request failed. Please try again.']) {
    final map = _asMap(body);
    return (map['message'] ?? map['error'] ?? fallback).toString();
  }

  static Future<void> _captureResponseHeaders(Headers headers) async {
    final csrf = headers.value('x-csrf-token');
    if (csrf != null && csrf.isNotEmpty) {
      await SecureStorageService.saveCsrfToken(csrf);
    }
    final cookieLines = headers['set-cookie'] ?? const <String>[];
    String? access;
    String? refresh;
    for (final line in cookieLines) {
      final pair = line.split(';').first.trim();
      final idx = pair.indexOf('=');
      if (idx <= 0) continue;
      final key = pair.substring(0, idx).trim();
      final val = pair.substring(idx + 1).trim();
      if (key == 'school_access_token' && val.isNotEmpty) access = val;
      if (key == 'school_refresh_token' && val.isNotEmpty) refresh = val;
    }
    if (access != null || refresh != null) {
      await SecureStorageService.saveSessionTokens(accessToken: access, refreshToken: refresh);
    }
  }

  static Future<Map<String, dynamic>> _buildHeaders({
    bool includeCookies = false,
    bool refreshOnly = false,
    String? method,
  }) async {
    final headers = <String, dynamic>{};
    final access = await SecureStorageService.getAccessToken();
    final refresh = await SecureStorageService.getRefreshToken();
    final csrf = await SecureStorageService.getCsrfToken();

    if (!refreshOnly && access != null && access.isNotEmpty) {
      headers['Authorization'] = 'Bearer $access';
    }
    if (method != null && !['GET', 'HEAD', 'OPTIONS'].contains(method.toUpperCase())) {
      if (csrf != null && csrf.isNotEmpty) {
        headers['X-CSRF-Token'] = csrf;
      }
    }
    if (includeCookies) {
      final parts = <String>[];
      if (!refreshOnly && access != null && access.isNotEmpty) {
        parts.add('school_access_token=$access');
      }
      if (refresh != null && refresh.isNotEmpty) {
        parts.add('school_refresh_token=$refresh');
      }
      if (parts.isNotEmpty) headers['Cookie'] = parts.join('; ');
    }
    return headers;
  }

  static Future<bool> refreshSession() {
    _refreshFuture ??= _performRefresh().whenComplete(() => _refreshFuture = null);
    return _refreshFuture!;
  }

  static Future<bool> _performRefresh() async {
    final refreshToken = await SecureStorageService.getRefreshToken();
    if (refreshToken == null || refreshToken.isEmpty) {
      await SecureStorageService.clearSession();
      return false;
    }
    try {
      final res = await _dio.post<dynamic>(
        '/auth/refresh',
        data: {'portal': 'staff-app'},
        options: Options(
          headers: await _buildHeaders(includeCookies: true, refreshOnly: true, method: 'POST'),
          validateStatus: (s) => s != null && s < 500,
        ),
      );
      await _captureResponseHeaders(res.headers);
      if (res.statusCode == 200) {
        return true;
      }
    } catch (_) {
      // Refresh failed
    }
    await SecureStorageService.clearSession();
    onSessionExpired?.call();
    return false;
  }

  static Future<Response<dynamic>> request(
    String method,
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    bool retryOnUnauthorized = true,
  }) async {
    try {
      final res = await _dio.request<dynamic>(
        path,
        data: data,
        queryParameters: queryParameters,
        options: Options(
          method: method,
          headers: await _buildHeaders(method: method),
          validateStatus: (s) => s != null && s < 500,
        ),
      );
      await _captureResponseHeaders(res.headers);

      if (res.statusCode == 401 && retryOnUnauthorized) {
        final refreshed = await refreshSession();
        if (refreshed) {
          return await request(
            method,
            path,
            data: data,
            queryParameters: queryParameters,
            retryOnUnauthorized: false,
          );
        }
        throw const ApiException('Your session has expired. Please sign in again.', statusCode: 401, code: 'SESSION_EXPIRED');
      }

      if ((res.statusCode ?? 500) >= 400) {
        final body = _asMap(res.data);
        throw ApiException(
          _extractMessage(body),
          statusCode: res.statusCode,
          code: body['code']?.toString(),
        );
      }

      return res;
    } on DioException catch (err) {
      if (err.type == DioExceptionType.connectionTimeout ||
          err.type == DioExceptionType.receiveTimeout ||
          err.type == DioExceptionType.connectionError) {
        throw const ApiException(
          'Unable to reach SSVM ERP server. Check your network connection and API URL.',
          statusCode: 0,
          code: 'NETWORK_ERROR',
        );
      }
      final body = _asMap(err.response?.data);
      throw ApiException(
        _extractMessage(body, 'Network request failed.'),
        statusCode: err.response?.statusCode,
        code: body['code']?.toString(),
      );
    }
  }

  static Future<dynamic> get(String path, {Map<String, dynamic>? query}) async {
    final res = await request('GET', path, queryParameters: query);
    final map = _asMap(res.data);
    return map.containsKey('data') ? map['data'] : res.data;
  }

  static Future<Map<String, dynamic>> getRaw(String path, {Map<String, dynamic>? query}) async {
    final res = await request('GET', path, queryParameters: query);
    return _asMap(res.data);
  }

  static Future<dynamic> post(String path, {dynamic data}) async {
    final res = await request('POST', path, data: data);
    final map = _asMap(res.data);
    return map.containsKey('data') ? map['data'] : res.data;
  }

  static Future<dynamic> patch(String path, {dynamic data}) async {
    final res = await request('PATCH', path, data: data);
    final map = _asMap(res.data);
    return map.containsKey('data') ? map['data'] : res.data;
  }
}
