import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import '../constants/app_constants.dart';

Future<String> currentOwner(FlutterSecureStorage storage) async {
  final user = await storage.read(key: AppConstants.userKey);
  if (user != null) {
    final id = (jsonDecode(user) as Map)['id'];
    if (id is String && id.isNotEmpty) return id;
  }
  if ((await storage.read(key: AppConstants.tokenKey))?.isNotEmpty == true)
    throw StateError('No account identity available');
  return 'anonymous_local';
}
