/// API endpoint can be changed per environment without editing source.
/// Android emulator: http://10.0.2.2:5000/api/v1
/// Physical device: --dart-define=API_BASE_URL=http://<LAN-IP>:5000/api/v1
/// Production: use an HTTPS API_BASE_URL.
class ApiConfig {
  static const String baseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:5000/api/v1',
  );
  static const Duration connectTimeout = Duration(seconds: 12);
  static const Duration receiveTimeout = Duration(seconds: 20);
}
