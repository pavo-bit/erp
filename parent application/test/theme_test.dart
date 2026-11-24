import 'package:flutter_test/flutter_test.dart';
import 'package:ssvm_parent_app/core/theme/app_theme.dart';

void main() {
  test('SSVM Parent uses the locked forest-green identity', () {
    expect(AppTheme.forest.value, 0xFF154C3A);
    expect(AppTheme.ivory.value, 0xFFF7F8F4);
    expect(AppTheme.sage.value, 0xFFE8F1EB);
    expect(AppTheme.gold.value, 0xFFE4B85A);
  });
}
