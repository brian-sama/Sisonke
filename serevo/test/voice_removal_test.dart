import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serevo/features/journal/screens/voice_journal_screen.dart';

void main() {
  for (final confirm in [false, true]) {
    testWidgets('Voice removal with large text, confirm = $confirm', (
      tester,
    ) async {
      bool? decision;
      await tester.pumpWidget(
        MaterialApp(
          home: MediaQuery(
            data: const MediaQueryData(textScaler: TextScaler.linear(1.6)),
            child: Scaffold(
              body: Builder(
                builder: (context) => TextButton(
                  onPressed: () async {
                    decision = await confirmVoiceRemoval(context);
                  },
                  child: const Text('Open'),
                ),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Open'));
      await tester.pumpAndSettle();
      expect(decision, isNull);
      await tester.tap(find.text(confirm ? 'Delete audio' : 'Keep recording'));
      await tester.pumpAndSettle();
      expect(decision, confirm);
    });
  }
}
