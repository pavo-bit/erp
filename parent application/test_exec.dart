
import 'package:flutter_tools/executable.dart' as executable;

void main(List<String> args) async {
  print('Calling executable.main...');
  await executable.main(['--version']);
  print('executable.main finished!');
}

