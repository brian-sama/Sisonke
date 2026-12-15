import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import 'package:serevo/shared/widgets/index.dart';

class TalkToCounselorScreen extends StatelessWidget {
  const TalkToCounselorScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: SerevoAppBar(
        title: 'Counselling',
        fallbackBackLocation: '/home',
        actions: [
          IconButton(
            tooltip: 'Urgent help',
            icon: Icon(
              Icons.sos_rounded,
              color: Theme.of(context).colorScheme.error,
            ),
            onPressed: () => context.push('/emergency'),
          ),
        ],
      ),
      body: Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 640),
          child: ListView(
            padding: const EdgeInsets.all(18),
            children: [
              const Text(
                'How would you like to talk?',
                style: TextStyle(fontSize: 24, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 8),
              const Text(
                'Choose a way that feels safe. A counsellor may take time to respond.',
              ),
              const SizedBox(height: 18),
              Card(
                clipBehavior: Clip.antiAlias,
                child: Column(
                  children: [
                    for (final option in const [
                      (
                        Icons.support_agent_rounded,
                        'Request a chat',
                        'live_chat',
                      ),
                      (
                        Icons.chat_bubble_outline_rounded,
                        'Leave a message',
                        'leave_message',
                      ),
                      (
                        Icons.mic_none_rounded,
                        'Send a voice note',
                        'voice_note',
                      ),
                      (Icons.phone_outlined, 'Request a callback', 'callback'),
                    ])
                      ListTile(
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 6,
                        ),
                        leading: Icon(
                          option.$1,
                          color: Theme.of(context).colorScheme.primary,
                        ),
                        title: Text(option.$2),
                        subtitle: option.$3 == 'callback'
                            ? const Text('Choose a safe number')
                            : null,
                        trailing: const Icon(Icons.chevron_right_rounded),
                        onTap: () => context.push(
                          '/counselor-request?method=${option.$3}',
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: () => context.push('/case-history'),
                icon: const Icon(Icons.history_rounded),
                label: const Text('My requests and replies'),
              ),
              ListTile(
                leading: Icon(
                  Icons.health_and_safety_rounded,
                  color: Theme.of(context).colorScheme.error,
                ),
                title: const Text('Urgent help'),
                onTap: () => context.push('/emergency'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
