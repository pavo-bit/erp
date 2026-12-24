/// Environment configuration for SSVM Staff Android App.
/// Android emulator (debug): http://10.0.2.2:5000/api/v1
/// Physical device (debug): --dart-define=API_BASE_URL=http://<LAN-IP>:5000/api/v1
/// Production (release): --dart-define=API_BASE_URL=https://api.yourdomain.com/api/v1 --dart-define=SHOW_DEMO_CREDENTIALS=false
class ApiConfig {
  static const String _rawBaseUrl = String.fromEnvironment('API_BASE_URL');
  static const String _debugDefaultBaseUrl = 'http://10.0.2.2:5000/api/v1';

  static const bool isProductionBuild = bool.fromEnvironment('dart.vm.product');

  static const bool _showDemoFlag = bool.fromEnvironment(
    'SHOW_DEMO_CREDENTIALS',
    defaultValue: true,
  );

  /// Resolved API base URL. Debug builds fall back to emulator host; release builds require explicit HTTPS.
  static String get baseUrl => resolveBaseUrl(
        rawUrl: _rawBaseUrl,
        production: isProductionBuild,
      );

  /// Demo credentials are strictly impossible in production builds even if SHOW_DEMO_CREDENTIALS=true.
  static bool get showDemoCredentials => isDemoDisplayAllowed(
        production: isProductionBuild,
        showDemoFlag: _showDemoFlag,
      );

  static bool isDemoDisplayAllowed({
    required bool production,
    required bool showDemoFlag,
  }) {
    if (production) return false;
    return showDemoFlag;
  }

  static String resolveBaseUrl({
    required String rawUrl,
    required bool production,
  }) {
    final trimmed = rawUrl.trim();
    if (!production && trimmed.isEmpty) {
      return _debugDefaultBaseUrl;
    }
    if (trimmed.isEmpty) {
      throw StateError(
        'API_BASE_URL must be explicitly provided via --dart-define=API_BASE_URL=https://... for release builds.',
      );
    }
    final uri = Uri.tryParse(trimmed);
    if (uri == null || !uri.hasScheme || uri.host.isEmpty) {
      throw StateError('Invalid API_BASE_URL: "$trimmed".');
    }
    if (production && uri.scheme.toLowerCase() != 'https') {
      throw StateError(
        'Release builds require an HTTPS API_BASE_URL (received "${uri.scheme}").',
      );
    }
    return trimmed;
  }

  static void validateConfig({
    bool? productionOverride,
    String? baseUrlOverride,
  }) {
    resolveBaseUrl(
      rawUrl: baseUrlOverride ?? _rawBaseUrl,
      production: productionOverride ?? isProductionBuild,
    );
  }

  static const Duration connectTimeout = Duration(seconds: 12);
  static const Duration receiveTimeout = Duration(seconds: 20);
}
