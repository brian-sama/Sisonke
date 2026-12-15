import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:serevo/features/efriend/screens/efriend_screen.dart';
import 'package:serevo/features/checkin/services/trigger_pattern_service.dart';
import 'package:serevo/features/journal/services/journal_encryption_service.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({'user_persona': 'male'});
    FlutterSecureStorage.setMockInitialValues({});
  });
  testWidgets('everyday prompt stays editable and never auto-sends', (
    tester,
  ) async {
    await tester.pumpWidget(const MaterialApp(home: EFriendScreen()));
    await tester.pump(const Duration(milliseconds: 200));
    expect(find.text('Feelix · AI'), findsOneWidget);
    await tester.tap(find.text('Just chat'));
    await tester.pump();
    expect(
      tester.widget<TextField>(find.byType(TextField).first).controller!.text,
      contains('fun topic'),
    );
    expect(find.text('Rate reply'), findsNothing);
  });
  testWidgets('chat mode can be changed without sending a message', (
    tester,
  ) async {
    await tester.pumpWidget(const MaterialApp(home: EFriendScreen()));
    await tester.tap(find.byIcon(Icons.menu_rounded).first);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    await tester.tap(find.text('Distract me').last);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.widgetWithText(InputChip, 'Distract me'), findsOneWidget);
  });
  test('a new profile cannot infer a pattern', () {
    expect(TriggerPatternService.analyze([]).hasSufficientData, isFalse);
  });
  test('journal metadata and tags are private across accounts', () async {
    final vault = JournalEncryptionService();
    final text = await vault.encryptField('My journal entry');
    expect(text, isNot(contains('My journal entry')));
    expect(await vault.decryptField(text), 'My journal entry');
    expect(await vault.ownerTag('a'), isNot(await vault.ownerTag('b')));
    final parts = text.split('.');
    parts[2] = (parts[2].startsWith('A') ? 'B' : 'A') + parts[2].substring(1);
    await expectLater(vault.decrypt(parts.join('.')), throwsFormatException);
  });
}
