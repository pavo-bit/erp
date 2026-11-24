/// Centralized API configuration for SSVM ERP Backend communication
class ApiConfig {
  // Use 10.0.2.2 for Android Emulator, or localhost for web/desktop, or custom LAN IP for physical device
  static const String defaultBaseUrl = 'http://10.0.2.2:5000/api/v1';
  static const String webBaseUrl = 'http://localhost:5000/api/v1';

  static String baseUrl = defaultBaseUrl;

  // Authentication endpoints
  static String get loginUrl => '$baseUrl/auth/login';
  static String get meUrl => '$baseUrl/auth/me';
  static String get logoutUrl => '$baseUrl/auth/logout';

  // Guardian & Student endpoints
  static String get guardianProfileUrl => '$baseUrl/guardians/profile';
  static String studentDetailsUrl(String id) => '$baseUrl/students/$id';
  static String studentAttendanceUrl(String id) => '$baseUrl/students/$id/attendance';
  static String studentFeesUrl(String id) => '$baseUrl/students/$id/fees';
  static String studentAcademicsUrl(String id) => '$baseUrl/students/$id/academics';

  // Notices & Announcements
  static String get noticesUrl => '$baseUrl/communications/notices';

  // Timeout settings
  static const Duration requestTimeout = Duration(seconds: 15);
}
