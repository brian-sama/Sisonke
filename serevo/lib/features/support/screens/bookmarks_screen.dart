import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../resources/providers/resource_provider.dart';
import '../../../shared/models/resource.dart';

class BookmarksScreen extends ConsumerStatefulWidget {
  const BookmarksScreen({super.key});
  @override
  ConsumerState<BookmarksScreen> createState() => _SavedResources();
}

class _SavedResources extends ConsumerState<BookmarksScreen> {
  late Future<List<OfflineResource>> items;
  @override
  void initState() {
    super.initState();
    items = ref.read(resourceServiceProvider).getOfflineResources();
  }

  void reload() {
    if (mounted)
      setState(
        () => items = ref.read(resourceServiceProvider).getOfflineResources(),
      );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Saved bookmarks')),
    body: FutureBuilder<List<OfflineResource>>(
      future: items,
      builder: (context, snapshot) {
        if (snapshot.hasError)
          return Center(
            child: TextButton(
              onPressed: reload,
              child: const Text('Retry loading bookmarks'),
            ),
          );
        if (!snapshot.hasData)
          return const Center(child: CircularProgressIndicator());
        final saved = snapshot.data!;
        if (saved.isEmpty)
          return Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.bookmark_border, size: 42),
                  const SizedBox(height: 12),
                  const Text(
                    'Save a resource for offline reading and it will appear here on this device.',
                    textAlign: TextAlign.center,
                  ),
                  TextButton(
                    onPressed: () async {
                      await context.push('/resources');
                      reload();
                    },
                    child: const Text('Explore resources'),
                  ),
                ],
              ),
            ),
          );
        return ListView.builder(
          itemCount: saved.length,
          itemBuilder: (context, index) {
            final item = saved[index];
            return ListTile(
              title: Text(item.title),
              subtitle: const Text('Available offline'),
              leading: const Icon(Icons.bookmark),
              onTap: () async {
                await context.push('/resources/${item.id}');
                reload();
              },
              trailing: IconButton(
                tooltip: 'Remove bookmark',
                icon: const Icon(Icons.bookmark_remove_outlined),
                onPressed: () async {
                  try {
                    await ref
                        .read(resourceProvider(item.id).notifier)
                        .removeFromOffline(item.id);
                    reload();
                  } catch (_) {
                    if (context.mounted)
                      ScaffoldMessenger.of(context).showSnackBar(
                        const SnackBar(
                          content: Text('Could not remove bookmark.'),
                        ),
                      );
                  }
                },
              ),
            );
          },
        );
      },
    ),
  );
}
