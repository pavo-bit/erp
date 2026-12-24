/// Environment configuration for SSVM Staff Android App.
/// Android emulator: http://10.0.2.2:5000/api/v1
/// Physical device: --dart-define=API_BASE_URL=http://<LAN-IP>:5000/api/v1
/// Production: --dart-define=API_BASE_URL=https://api.yourdomain.com/api/v1 --dart-define=SHOW_DEMO_CREDENTIALS=false
class ApiConfig {
  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:5000/api/v1',
  );

  static const bool isProductionBuild = bool.fromEnvironment('dart.vm.product');

  /// Demo credentials are visible ONLY in non-production builds when explicitly allowed.
  static const bool showDemoCredentials = bool.fromEnvironment(
    'SHOW_DEMO_CREDENTIALS',
    defaultValue: !isProductionBuild,
  );

  static const Duration connectTimeout = Duration(seconds: 12);
  static const Duration receiveTimeout = Duration(seconds: 20);
}
