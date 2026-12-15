import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:serevo/shared/widgets/index.dart';
import 'package:serevo/theme/serevo_colors.dart';

class CheckInScreen extends StatelessWidget {
  const CheckInScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return SerevoScaffold(
      title: 'Check-In',
      fallbackBackLocation: '/home',
      actions: [
        IconButton(
          icon: const Icon(
            Icons.health_and_safety_rounded,
            color: SerevoColors.danger,
          ),
          tooltip: 'Urgent help',
          onPressed: () => context.push('/emergency'),
        ),
      ],
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
        children: [
          const SoftSectionHeader(
            title: 'What would help right now?',
            subtitle: 'Check in, write a thought or take a short break.',
          ),
          const SizedBox(height: 14),
          AdaptiveToolGrid(
            children: [
              PastelToolCard(
                title: 'Mood Check-In',
                subtitle: 'Log how you feel now',
                icon: Icons.mood_rounded,
                color: SerevoColors.primaryDim,
                onTap: () => context.push('/check-in/reflection'),
              ),
              PastelToolCard(
                title: 'Mood History',
                subtitle: 'Trends & triggers',
                icon: Icons.insights_rounded,
                color: SerevoColors.secondaryDim,
                onTap: () => context.push('/check-in/mood'),
              ),
              PastelToolCard(
                title: 'Journal',
                subtitle: 'Write or record a thought',
                icon: Icons.edit_note_rounded,
                color: SerevoColors.lemon,
                onTap: () => context.push('/check-in/journal'),
              ),
              PastelToolCard(
                title: '1 min Breathing',
                subtitle: 'Slow the moment',
                icon: Icons.self_improvement_rounded,
                color: SerevoColors.mint,
                onTap: () => context.push('/breathing'),
              ),
              PastelToolCard(
                title: 'Grounding',
                subtitle: 'Come back to now',
                icon: Icons.landscape_rounded,
                color: SerevoColors.blush,
                onTap: () => context.push('/grounding'),
              ),
              PastelToolCard(
                title: 'Goal Tracker',
                subtitle: 'One small step',
                icon: Icons.flag_rounded,
                color: SerevoColors.lavender,
                onTap: () => context.push('/check-in/recovery'),
              ),
            ],
          ),
          const SizedBox(height: 22),
          RoundedPrimaryButton(
            label: 'Talk to a counsellor',
            icon: Icons.support_agent_rounded,
            onPressed: () => context.push('/talk-to-counselor'),
          ),
        ],
      ),
    );
  }
}
