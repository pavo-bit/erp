import '../core/storage/secure_storage_service.dart';
import '../network/api_client.dart';
import 'auth_models.dart';

class AuthService {
  /// Authenticates using Employee ID or Email against the canonical /auth/login endpoint.
  static Future<LoginOutcome> login({
    required String identifier,
    required String password,
  }) async {
    final res = await ApiClient.request(
      'POST',
      '/auth/login',
      data: {
        'email': identifier.trim(),
        'password': password,
        'portal': 'staff-app',
      },
      retryOnUnauthorized: false,
    );

    final body = res.data is Map ? Map<String, dynamic>.from(res.data as Map) : <String, dynamic>{};
    final data = body['data'] is Map ? Map<String, dynamic>.from(body['data'] as Map) : <String, dynamic>{};

    if (data['requires2FA'] == true && data['pendingToken'] != null) {
      return LoginOutcome(
        requires2FA: true,
        pendingToken: data['pendingToken'].toString(),
      );
    }

    final user = await fetchCurrentUser();
    return LoginOutcome(requires2FA: false, user: user);
  }

  static Future<StaffUser> verifyMfa({
    required String pendingToken,
    required String code,
  }) async {
    await ApiClient.request(
      'POST',
      '/2fa/validate',
      data: {
        'pendingToken': pendingToken,
        'token': code.trim(),
      },
      retryOnUnauthorized: false,
    );
    return fetchCurrentUser();
  }

  static Future<void> requestPasswordReset(String email) async {
    await ApiClient.request(
      'POST',
      '/auth/forgot-password',
      data: {'email': email.trim()},
      retryOnUnauthorized: false,
    );
  }

  static Future<StaffUser> fetchCurrentUser() async {
    final raw = await ApiClient.get('/auth/me');
    final map = raw is Map<String, dynamic> ? raw : Map<String, dynamic>.from(raw as Map);
    final user = StaffUser.fromJson(map);
    if (user.role == 'SUPER_ADMIN' || user.role == 'PARENT' || user.role == 'STUDENT' || user.role == 'ALUMNI') {
      await SecureStorageService.clearSession();
      throw const ApiException('This account is not authorised for the Staff App.', statusCode: 403, code: 'WRONG_PORTAL');
    }
    await SecureStorageService.saveUser(user.toJson());
    return user;
  }

  static Future<List<SchoolModuleEntitlement>> fetchModuleEntitlements() async {
    final raw = await ApiClient.get('/schools/me/modules');
    final list = raw is List ? raw : <dynamic>[];
    return list
        .whereType<Map>()
        .map((e) => SchoolModuleEntitlement.fromJson(Map<String, dynamic>.from(e)))
        .toList();
  }

  static Future<void> logout() async {
    try {
      await ApiClient.request(
        'POST',
        '/auth/logout',
        data: {'portal': 'staff-app'},
        retryOnUnauthorized: false,
      );
    } catch (_) {
      // Clear local encrypted session even if network logout fails
    } finally {
      await SecureStorageService.clearSession();
    }
  }
}
