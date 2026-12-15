import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:serevo/shared/widgets/serevo_mark.dart';

void main() {
  for (final dark in [true, false]) {
    testWidgets('Brand asset follows theme, dark = $dark', (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          theme: dark ? ThemeData.dark() : ThemeData.light(),
          home: const Center(child: SerevoMark(size: 32, label: 'Serevo')),
        ),
      );
      final image = tester.widget<Image>(find.byType(Image));
      expect(
        (image.image as AssetImage).assetName,
        dark ? 'assets/mark_white.png' : 'assets/logo.png',
      );
      expect(image.semanticLabel, 'Serevo');
      expect(tester.getSize(find.byType(Image)), const Size.square(32));
    });
  }
  testWidgets('Dark chat cards keep the reverse mark in light mode', (
    tester,
  ) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: Center(child: SerevoMark(size: 24, reverse: true)),
      ),
    );
    final image = tester.widget<Image>(find.byType(Image));
    expect((image.image as AssetImage).assetName, 'assets/mark_white.png');
    expect(image.excludeFromSemantics, isTrue);
  });
}
