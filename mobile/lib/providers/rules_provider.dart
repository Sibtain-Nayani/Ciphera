import 'package:flutter/foundation.dart';
import '../models/rule_type.dart';

class RulesProvider extends ChangeNotifier {
  final Map<String, bool> _enabled = {
    for (final r in allRules) r.id: true,
  };

  double _threshold = 0.5;
  bool _mlScoringEnabled = false;

  double get threshold => _threshold;
  bool get mlScoringEnabled => _mlScoringEnabled;

  void setThreshold(double value) {
    _threshold = value;
    notifyListeners();
  }

  void setMlScoringEnabled(bool value) {
    _mlScoringEnabled = value;
    notifyListeners();
  }

  bool isEnabled(String entityType) {
    final normalizedUpper = entityType.toUpperCase().replaceAll('-', '_');
    final mapped = backendTypeToRuleId[normalizedUpper];
    if (mapped != null) return _enabled[mapped] ?? true;

    final key = entityType.toLowerCase().replaceAll('-', '_');
    if (!_enabled.containsKey(key)) return true;
    return _enabled[key]!;
  }

  bool ruleValue(String id) => _enabled[id] ?? true;

  void toggle(String id, bool value) {
    _enabled[id] = value;
    notifyListeners();
  }

  String get enabledBackendEntityTypesCsv {
    final active = allRules.where((r) => _enabled[r.id] ?? true).toList();
    if (active.length == allRules.length) return 'all';
    if (active.isEmpty) return 'NONE';
    return active.map((r) => r.backendEntityType).join(',');
  }
}