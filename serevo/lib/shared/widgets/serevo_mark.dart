import 'package:flutter/material.dart';

/// Shared by the home tab and chat, which both stay mounted when switching tabs.
final currentCompanion = ValueNotifier<String>('Felicia');

class SerevoMark extends StatelessWidget {
  const SerevoMark({super.key, required this.size, this.reverse, this.label});
  final double size;
  final bool? reverse;
  final String? label;
  @override
  Widget build(BuildContext context) {
    final white = reverse ?? (Theme.of(context).brightness == Brightness.dark);
    return Image.asset(
      white ? 'assets/mark_white.png' : 'assets/logo.png',
      width: size,
      height: size,
      fit: BoxFit.contain,
      excludeFromSemantics: label == null,
      semanticLabel: label,
      filterQuality: FilterQuality.medium,
    );
  }
}
