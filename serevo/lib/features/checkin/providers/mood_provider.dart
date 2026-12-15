import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../../../core/services/owner.dart';
import '../../journal/services/journal_encryption_service.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:serevo/core/services/local_database_service.dart';
import 'package:serevo/core/services/providers.dart';
import 'package:serevo/core/services/widget_service.dart';
import 'package:serevo/shared/models/mood.dart';
import 'package:uuid/uuid.dart';

final moodEntriesProvider =
    StateNotifierProvider<MoodNotifier, List<MoodEntry>>((ref) {
      final dbService = ref.watch(localDatabaseServiceProvider);
      return MoodNotifier(dbService);
    });

class MoodNotifier extends StateNotifier<List<MoodEntry>> {
  final LocalDatabaseService _dbService;

  MoodNotifier(this._dbService) : super([]) {
    loadMoods();
  }

  final _crypto = JournalEncryptionService();
  Future<void> loadMoods() async {
    final moods = await _dbService.getAllMoods();
    final owner = await currentOwner(const FlutterSecureStorage());
    final tag = await _crypto.ownerTag(owner);
    final visible = <MoodEntry>[];
    for (final entry in moods) {
      final owned = entry.tags.where((t) => t.startsWith('owner:'));
      if (owned.isEmpty ? owner != 'anonymous_local' : !owned.contains(tag))
        continue;
      final tags = <String>[];
      for (final t in entry.tags) {
        if (!t.startsWith('owner:')) tags.add(await _crypto.decryptField(t));
      }
      visible.add(
        entry.copyWith(
          note: entry.note == null
              ? null
              : await _crypto.decryptField(entry.note!),
          tags: tags,
        ),
      );
    }
    state = visible;
  }

  Future<void> addMood({
    required MoodType mood,
    int energyLevel = 5,
    String? note,
    List<String> tags = const [],
  }) async {
    final entry = MoodEntry(
      id: const Uuid().v4(),
      mood: mood,
      timestamp: DateTime.now(),
      energyLevel: energyLevel,
      note: note == null ? null : await _crypto.encryptField(note),
      tags: [
        await _crypto.ownerTag(
          await currentOwner(const FlutterSecureStorage()),
        ),
        for (final t in tags) await _crypto.encryptField(t),
      ],
    );

    await _dbService.saveMood(entry);
    await loadMoods();

    try {
      final journals = await _dbService.getAllJournals();
      final gratitudeCount = journals
          .where((j) => j.tags.contains('gratitude'))
          .length;

      await WidgetService.syncSnapshot(
        WidgetService.snapshotForMood(
          mood: mood,
          gratitudeStars: gratitudeCount,
        ),
      );
    } catch (_) {
      // Widget sync should never block mood logging.
    }
  }

  Future<void> deleteMood(int isarId) async {
    await _dbService.deleteMood(isarId);
    await loadMoods();
  }
}
