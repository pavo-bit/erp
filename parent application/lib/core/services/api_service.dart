import 'package:dio/dio.dart';
import '../config/api_config.dart';
import 'storage_service.dart';

class ApiException implements Exception {
  final String message;
  final int? statusCode;
  final String? code;
  const ApiException(this.message, {this.statusCode, this.code});
  @override
  String toString() => message;
}

/// Native client for the shared SSVM ERP API.
///
/// The backend issues school_access_token and school_refresh_token as cookies.
/// Flutter stores those cookie values in encrypted Android storage, sends the
/// access token as Bearer for API calls, and sends the refresh cookie only to
/// /auth/refresh and /auth/logout.
class ApiService {
  static final Dio _dio = Dio(BaseOptions(
    baseUrl: ApiConfig.baseUrl,
    connectTimeout: ApiConfig.connectTimeout,
    receiveTimeout: ApiConfig.receiveTimeout,
    headers: const {'Accept': 'application/json'},
    contentType: Headers.jsonContentType,
  ));
  static Future<bool>? _refreshFuture;

  static Map<String, dynamic> _map(dynamic value) {
    if (value is Map<String, dynamic>) return value;
    if (value is Map) return Map<String, dynamic>.from(value);
    return <String, dynamic>{};
  }

  static String _message(dynamic body, [String fallback = 'Something went wrong. Please try again.']) {
    final value = _map(body);
    return (value['message'] ?? value['error'] ?? fallback).toString();
  }

  static Future<void> _captureCookies(Headers headers) async {
    final cookieLines = headers['set-cookie'] ?? const <String>[];
    String? access;
    String? refresh;
    for (final line in cookieLines) {
      final pair = line.split(';').first.trim();
      final separator = pair.indexOf('=');
      if (separator <= 0) continue;
      final key = pair.substring(0, separator).trim();
      final value = pair.substring(separator + 1).trim();
      if (key == 'school_access_token') access = value;
      if (key == 'school_refresh_token') refresh = value;
    }
    if (access != null || refresh != null) {
      await StorageService.saveSessionCookies(accessToken: access, refreshToken: refresh);
    }
  }

  static Future<Map<String, dynamic>> _headers({
    bool includeCookies = false,
    bool refreshOnly = false,
  }) async {
    final result = <String, dynamic>{};
    final access = await StorageService.getAccessToken();
    final refresh = await StorageService.getRefreshToken();
    if (access != null && access.isNotEmpty) result['Authorization'] = 'Bearer $access';
    if (includeCookies) {
      final values = <String>[];
      if (!refreshOnly && access != null && access.isNotEmpty) {
        values.add('school_access_token=$access');
      }
      if (refresh != null && refresh.isNotEmpty) {
        values.add('school_refresh_token=$refresh');
      }
      if (values.isNotEmpty) result['Cookie'] = values.join('; ');
    }
    return result;
  }

  static Future<Response<dynamic>> _request(
    String method,
    String path, {
    dynamic data,
    Map<String, dynamic>? queryParameters,
    bool retryAfterRefresh = true,
    bool cookieLifecycle = false,
  }) async {
    try {
      final headers = await _headers(
        includeCookies: cookieLifecycle,
        refreshOnly: path == '/auth/refresh',
      );
      final response = await _dio.request<dynamic>(
        path,
        data: data,
        queryParameters: queryParameters,
        options: Options(method: method, headers: headers),
      );
      await _captureCookies(response.headers);
      return response;
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (status == 401 &&
          retryAfterRefresh &&
          path != '/auth/login' &&
          path != '/auth/refresh' &&
          path != '/auth/logout' &&
          await refreshSession()) {
        return _request(
          method, path, data: data, queryParameters: queryParameters,
          retryAfterRefresh: false, cookieLifecycle: cookieLifecycle,
        );
      }
      if (status == 401 && path != '/auth/login' && path != '/auth/refresh') {
        await StorageService.clearSession();
      }
      final fallback = error.type == DioExceptionType.connectionTimeout ||
              error.type == DioExceptionType.receiveTimeout
          ? 'The school server took too long to respond.'
          : error.type == DioExceptionType.connectionError
              ? 'Cannot connect to the school server. Check your network and API address.'
              : 'Request failed. Please try again.';
      throw ApiException(
        _message(error.response?.data, fallback),
        statusCode: status,
        code: _map(error.response?.data)['code']?.toString(),
      );
    }
  }

  static dynamic _unwrap(dynamic body) {
    final map = _map(body);
    if (map['success'] == false) {
      throw ApiException(_message(map), code: map['code']?.toString());
    }
    return map.containsKey('data') ? map['data'] : body;
  }

  static Future<Map<String, dynamic>> login(String identifier, String password) async {
    final response = await _request(
      'POST', '/auth/login',
      data: {'email': identifier.trim(), 'password': password, 'portal': 'parent-portal'},
      retryAfterRefresh: false,
    );
    return _map(_unwrap(response.data));
  }

  static Future<Map<String, dynamic>> verifyTwoFactor({
    required String pendingToken,
    required String code,
  }) async {
    final response = await _request(
      'POST', '/2fa/validate',
      data: {'pendingToken': pendingToken, 'token': code.trim()},
      retryAfterRefresh: false,
    );
    return _map(_unwrap(response.data));
  }

  static Future<bool> refreshSession() {
    final activeRefresh = _refreshFuture;
    if (activeRefresh != null) return activeRefresh;
    final refreshOperation = _performRefresh();
    _refreshFuture = refreshOperation;
    return refreshOperation.whenComplete(() {
      if (identical(_refreshFuture, refreshOperation)) _refreshFuture = null;
    });
  }

  static Future<bool> _performRefresh() async {
    try {
      final refresh = await StorageService.getRefreshToken();
      if (refresh == null || refresh.isEmpty) return false;
      final response = await _request(
        'POST', '/auth/refresh', data: const {},
        retryAfterRefresh: false, cookieLifecycle: true,
      );
      return _map(response.data)['success'] == true;
    } catch (_) {
      await StorageService.clearSession();
      return false;
    }
  }

  static Future<dynamic> get(String path, {Map<String, dynamic>? queryParameters}) async {
    final response = await _request('GET', path, queryParameters: queryParameters);
    return _unwrap(response.data);
  }

  static Future<dynamic> post(String path, Map<String, dynamic> body) async {
    final response = await _request('POST', path, data: body);
    return _unwrap(response.data);
  }

  static Future<Map<String, dynamic>?> restoreParentSession() async {
    final access = await StorageService.getAccessToken();
    final refresh = await StorageService.getRefreshToken();
    if ((access == null || access.isEmpty) && (refresh == null || refresh.isEmpty)) return null;
    try {
      final profile = _map(await get('/auth/me'));
      if (profile['role'] != 'PARENT') {
        await StorageService.clearSession();
        return null;
      }
      return profile;
    } catch (_) {
      if (await refreshSession()) {
        try {
          final profile = _map(await get('/auth/me'));
          if (profile['role'] == 'PARENT') return profile;
        } catch (_) {}
      }
      await StorageService.clearSession();
      return null;
    }
  }

  static Future<void> logout() async {
    try {
      await _request(
        'POST', '/auth/logout', data: const {},
        retryAfterRefresh: false, cookieLifecycle: true,
      );
    } catch (_) {
      // Always clear local credentials, even when offline.
    } finally {
      await StorageService.clearSession();
    }
  }
}
