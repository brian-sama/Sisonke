import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:serevo/shared/models/mood.dart';
import 'package:serevo/features/checkin/providers/mood_provider.dart';
import 'package:serevo/shared/widgets/index.dart';
import 'package:serevo/theme/serevo_colors.dart';

class MoodCheckinScreen extends ConsumerStatefulWidget {
  const MoodCheckinScreen({super.key});

  @override
  ConsumerState<MoodCheckinScreen> createState() => _MoodCheckinScreenState();
}

class _MoodCheckinScreenState extends ConsumerState<MoodCheckinScreen> {
  MoodType? _selectedMood;
  double _energyLevel = 5.0;
  final _noteController = TextEditingController();
  final Set<String> _selectedTriggers = {};

  static const List<String> _availableTriggers = [
    '😴 Sleep',
    '🎓 Studies',
    '💼 Work',
    '👥 Relationships',
    '🌧️ Loneliness',
    '🏠 Family',
    '💰 Finances',
    '📱 Social Media',
    '⚡ Sensory/Noise',
    '🏃 Health',
  ];

  @override
  void dispose() {
    _noteController.dispose();
    super.dispose();
  }

  Gradient _ambientGradient(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    if (isDark) {
      switch (_selectedMood) {
        case MoodType.great:
        case MoodType.okay:
          return const LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [Color(0xFF10131C), Color(0xFF162320)],
          );
        case MoodType.low:
        case MoodType.overwhelmed:
          return const LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [Color(0xFF10131C), Color(0xFF17202B)],
          );
        case MoodType.anxious:
        case MoodType.angry:
          return const LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [Color(0xFF10131C), Color(0xFF261820)],
          );
        case null:
          return const LinearGradient(
            begin: Alignment.topCenter,
            end: Alignment.bottomCenter,
            colors: [Color(0xFF10131C), Color(0xFF171B26)],
          );
      }
    }

    switch (_selectedMood) {
      case MoodType.great:
        return SerevoColors.forestBreeze;
      case MoodType.okay:
        return SerevoColors.forestBreeze;
      case MoodType.low:
      case MoodType.overwhelmed:
        return SerevoColors.morningMist;
      case MoodType.anxious:
      case MoodType.angry:
        return SerevoColors.pastelSunset;
      case null:
        return SerevoColors.forestBreeze;
    }
  }

  void _saveCheckin() async {
    if (_selectedMood == null) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          backgroundColor: Color(0xFFD68A7F),
          content: Text('Choose a mood to continue.'),
        ),
      );
      return;
    }

    await ref
        .read(moodEntriesProvider.notifier)
        .addMood(
          mood: _selectedMood!,
          energyLevel: _energyLevel.toInt(),
          note: _noteController.text,
          tags: _selectedTriggers.toList(),
        );

    if (mounted) {
      context.pop();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          backgroundColor: Color(0xFF921966),
          content: Text(
            'Check-in saved.',
            style: TextStyle(fontWeight: FontWeight.bold),
          ),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final isDark = theme.brightness == Brightness.dark;
    final cardBg = isDark
        ? theme.colorScheme.surfaceContainerHigh
        : Colors.white.withValues(alpha: 0.7);
    final cardBorder = isDark
        ? theme.colorScheme.outlineVariant
        : Colors.white.withValues(alpha: 0.4);
    final primaryTextColor = theme.colorScheme.onSurface;
    final secondaryTextColor = theme.colorScheme.onSurface.withValues(
      alpha: 0.65,
    );

    return Scaffold(
      appBar: const SerevoAppBar(title: 'Mood check-in'),
      body: AnimatedContainer(
        duration: const Duration(milliseconds: 600),
        decoration: BoxDecoration(gradient: _ambientGradient(context)),
        child: SingleChildScrollView(
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 80),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(28),
                  border: Border.all(color: cardBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'How are you feeling?',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w900,
                        color: primaryTextColor,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Choose the closest match.',
                      style: TextStyle(fontSize: 13, color: secondaryTextColor),
                    ),
                    const SizedBox(height: 18),
                    LayoutBuilder(
                      builder: (context, b) {
                        final scale =
                            MediaQuery.textScalerOf(context).scale(14) / 14;
                        final count = b.maxWidth >= 354 * scale
                            ? 3
                            : b.maxWidth >= 216 * scale
                            ? 2
                            : 1;
                        return Wrap(
                          spacing: 8,
                          runSpacing: 8,
                          children: [
                            for (final mood in MoodType.values)
                              SizedBox(
                                width: (b.maxWidth - 8 * (count - 1)) / count,
                                child: Semantics(
                                  selected: _selectedMood == mood,
                                  button: true,
                                  child: Material(
                                    color: _selectedMood == mood
                                        ? theme.colorScheme.primary.withValues(
                                            alpha: .11,
                                          )
                                        : theme.colorScheme.surface,
                                    shape: RoundedRectangleBorder(
                                      borderRadius: BorderRadius.circular(18),
                                      side: BorderSide(
                                        color: _selectedMood == mood
                                            ? theme.colorScheme.primary
                                            : theme.colorScheme.outlineVariant,
                                        width: _selectedMood == mood ? 2 : 1,
                                      ),
                                    ),
                                    clipBehavior: Clip.antiAlias,
                                    child: InkWell(
                                      onTap: () =>
                                          setState(() => _selectedMood = mood),
                                      child: Padding(
                                        padding: const EdgeInsets.symmetric(
                                          vertical: 12,
                                          horizontal: 4,
                                        ),
                                        child: Column(
                                          children: [
                                            Wrap(
                                              alignment: WrapAlignment.center,
                                              crossAxisAlignment:
                                                  WrapCrossAlignment.center,
                                              children: [
                                                ExcludeSemantics(
                                                  child: Text(
                                                    mood.emoji,
                                                    style: const TextStyle(
                                                      fontSize: 24,
                                                    ),
                                                  ),
                                                ),
                                                if (_selectedMood == mood)
                                                  Icon(
                                                    Icons.check_circle_rounded,
                                                    color: theme
                                                        .colorScheme
                                                        .primary,
                                                    size: 17,
                                                  ),
                                              ],
                                            ),
                                            Text(
                                              switch (mood) {
                                                MoodType.great => 'Great',
                                                MoodType.okay => 'Okay',
                                                MoodType.low => 'Low',
                                                MoodType.anxious => 'Anxious',
                                                MoodType.angry => 'Angry',
                                                MoodType.overwhelmed =>
                                                  'Overwhelmed',
                                              },
                                              textAlign: TextAlign.center,
                                              style: const TextStyle(
                                                fontSize: 14,
                                                fontWeight: FontWeight.w800,
                                              ),
                                            ),
                                            Text(
                                              mood.localLabel,
                                              textAlign: TextAlign.center,
                                              style: TextStyle(
                                                color: secondaryTextColor,
                                                fontSize: 12,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        );
                      },
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(28),
                  border: Border.all(color: cardBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      alignment: WrapAlignment.spaceBetween,
                      spacing: 10,
                      children: [
                        Text(
                          'Energy',
                          style: TextStyle(
                            fontSize: 16,
                            fontWeight: FontWeight.bold,
                            color: primaryTextColor,
                          ),
                        ),
                        Text(
                          '${_energyLevel.toInt()} / 10',
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w900,
                            color: isDark
                                ? theme.colorScheme.primary
                                : const Color(0xFF2E6F60),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    SliderTheme(
                      data: SliderTheme.of(context).copyWith(
                        activeTrackColor: isDark
                            ? theme.colorScheme.primary
                            : const Color(0xFF2E6F60),
                        inactiveTrackColor:
                            (isDark
                                    ? theme.colorScheme.primary
                                    : const Color(0xFF2E6F60))
                                .withValues(alpha: 0.15),
                        thumbColor: isDark
                            ? theme.colorScheme.primary
                            : const Color(0xFF2E6F60),
                        overlayColor:
                            (isDark
                                    ? theme.colorScheme.primary
                                    : const Color(0xFF2E6F60))
                                .withValues(alpha: 0.12),
                        valueIndicatorColor: isDark
                            ? theme.colorScheme.primary
                            : const Color(0xFF2E6F60),
                      ),
                      child: Slider(
                        value: _energyLevel,
                        min: 1,
                        max: 10,
                        divisions: 9,
                        label: _energyLevel.toInt().toString(),
                        onChanged: (value) =>
                            setState(() => _energyLevel = value),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(28),
                  border: Border.all(color: cardBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Anything to add?',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.bold,
                        color: primaryTextColor,
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _noteController,
                      maxLines: 4,
                      style: TextStyle(fontSize: 14, color: primaryTextColor),
                      decoration: InputDecoration(
                        fillColor: isDark
                            ? theme.colorScheme.surfaceContainerHighest
                            : Colors.white.withValues(alpha: 0.85),
                        hintText:
                            'Take your time, write as little or as much as you need...',
                        hintStyle: TextStyle(color: secondaryTextColor),
                        border: OutlineInputBorder(
                          borderRadius: BorderRadius.circular(20),
                          borderSide: BorderSide.none,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              // ── Recognise Triggers Section ─────────────────────────────
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: cardBg,
                  borderRadius: BorderRadius.circular(28),
                  border: Border.all(color: cardBorder),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      children: [
                        const Icon(
                          Icons.radar_rounded,
                          size: 18,
                          color: Color(0xFFCA0174),
                        ),
                        const SizedBox(width: 8),
                        Text(
                          'What affected you?',
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.bold,
                            color: primaryTextColor,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Text(
                      'Choose any that fit, or skip this step.',
                      style: TextStyle(
                        fontSize: 12.5,
                        color: secondaryTextColor,
                      ),
                    ),
                    const SizedBox(height: 14),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: _availableTriggers.map((trigger) {
                        final isSelected = _selectedTriggers.contains(trigger);
                        return FilterChip(
                          label: Text(trigger),
                          selected: isSelected,
                          onSelected: (selected) {
                            setState(() {
                              if (selected) {
                                _selectedTriggers.add(trigger);
                              } else {
                                _selectedTriggers.remove(trigger);
                              }
                            });
                          },
                          labelStyle: TextStyle(
                            fontSize: 12,
                            fontWeight: isSelected
                                ? FontWeight.w800
                                : FontWeight.w600,
                            color: isSelected ? Colors.white : primaryTextColor,
                          ),
                          backgroundColor: isDark
                              ? theme.colorScheme.surfaceContainerHighest
                              : Colors.white.withValues(alpha: 0.8),
                          selectedColor: const Color(0xFFCA0174),
                          checkmarkColor: Colors.white,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(16),
                            side: BorderSide(
                              color: isSelected
                                  ? const Color(0xFFCA0174)
                                  : (isDark
                                        ? theme.colorScheme.outlineVariant
                                        : Colors.black12),
                            ),
                          ),
                        );
                      }).toList(),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 24),
              SerevoButton(
                onPressed: _saveCheckin,
                label: 'Save check-in',
                icon: Icons.check_circle_outline_rounded,
                isFullWidth: true,
              ),
              const SizedBox(height: 48),
            ],
          ),
        ),
      ),
    );
  }
}
