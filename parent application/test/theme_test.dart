import 'package:flutter_test/flutter_test.dart';
import 'package:ssvm_parent_app/core/theme/app_theme.dart';

void main() {
  test('SSVM Parent uses the locked forest-green identity', () {
    expect(AppTheme.forest.toARGB32(), 0xFF154C3A);
    expect(AppTheme.ivory.toARGB32(), 0xFFF7F8F4);
    expect(AppTheme.sage.toARGB32(), 0xFFE8F1EB);
    expect(AppTheme.gold.toARGB32(), 0xFFE4B85A);
  });
}
