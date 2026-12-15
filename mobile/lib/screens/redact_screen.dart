import 'dart:async';
import 'dart:io';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:file_picker/file_picker.dart';
import 'package:image_picker/image_picker.dart';
import 'package:path_provider/path_provider.dart';
import '../models/entity.dart';
import '../models/token.dart';
import '../providers/auth_provider.dart';
import '../providers/rules_provider.dart';
import '../services/dashboard_service.dart';
import '../services/document_service.dart';
import '../services/redaction_service.dart';
import '../services/ocr_service.dart';
import '../services/image_redaction_service.dart';
import '../services/language_service.dart';
import '../services/local_stats_service.dart';
import '../utils/entity_colors.dart';
import '../utils/token_builder.dart';

class RedactScreen extends StatefulWidget {
  const RedactScreen({super.key});

  @override
  State<RedactScreen> createState() => _RedactScreenState();
}

class _RedactScreenState extends State<RedactScreen> {
  final _textController = TextEditingController();
  Timer? _debounce;
  List<DetectedEntity> _entities = [];
  bool _loading = false;
  bool _previewMode = false;
  bool _syntheticMode = false;
  String? _synthesizedText;
  String? _errorMessage;
  final Set<String> _rejectedKeys = {};
  final List<TapGestureRecognizer> _recognizers = [];
  LanguageMode _detectedLanguage = LanguageMode.english;
  DocumentClassification? _classification;
  OcrResult? _lastOcrResult;
  String? _lastImagePath;
  String? _lastPdfPath;
  String? _lastFilename;

  String _keyFor(RedactToken t) => '${t.start}-${t.end}-${t.type}';

  void _onTextChanged(String text) {
    _synthesizedText = null;
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 500), () => _runAnalysis(text));
  }

  Future<void> _onUploadPressed() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['txt', 'md', 'csv', 'json', 'pdf'],
    );
    if (result == null || result.files.single.path == null) return;

    final filePath = result.files.single.path!;
    final filename = result.files.single.name;

    if (filename.toLowerCase().endsWith('.pdf')) {
      if (!mounted) return;
      final useHindiOcr = await showModalBottomSheet<bool>(
        context: context,
        backgroundColor: const Color(0xFF121212),
        builder: (ctx) => SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              ListTile(
                leading: const Icon(Icons.picture_as_pdf, color: Color(0xFFF5C400)),
                title: const Text('Standard PDF analysis', style: TextStyle(color: Colors.white)),
                subtitle: const Text('Fast multi-page text extraction', style: TextStyle(color: Colors.white54, fontSize: 12)),
                onTap: () => Navigator.pop(ctx, false),
              ),
              ListTile(
                leading: const Icon(Icons.translate, color: Color(0xFFF5C400)),
                title: const Text('Hindi / Scanned PDF (Server OCR)', style: TextStyle(color: Colors.white)),
                subtitle: const Text('Tesseract OCR for Devanagari & scanned PDFs', style: TextStyle(color: Colors.white54, fontSize: 12)),
                onTap: () => Navigator.pop(ctx, true),
              ),
            ],
          ),
        ),
      );
      if (useHindiOcr == null) return;
      await _processPdf(filePath, filename, useHindiOcr: useHindiOcr);
      return;
    }

    try {
      final file = File(filePath);
      final content = await file.readAsString();
      setState(() {
        _lastPdfPath = null;
        _lastImagePath = null;
        _lastOcrResult = null;
        _lastFilename = filename;
        _synthesizedText = null;
      });
      _textController.text = content;
      _onTextChanged(content);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Loaded $filename')),
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not read file: $e')),
      );
    }
  }

  Future<void> _processPdf(String filePath, String filename, {required bool useHindiOcr}) async {
    setState(() => _loading = true);
    final threshold = context.read<RulesProvider>().threshold;
    try {
      if (useHindiOcr) {
        final result = await DocumentService.ocrAndAnalyzeHindiDocument(
          filePath: filePath,
          threshold: threshold,
        );
        final classification = await RedactionService.classify(result.text, filename: filename)
            .catchError((_) => DocumentClassification(documentType: 'unknown', confidence: 0, autoTemplate: ''));
        if (!mounted) return;
        _textController.text = result.text;
        setState(() {
          _lastPdfPath = filePath;
          _lastImagePath = null;
          _lastOcrResult = null;
          _lastFilename = filename;
          _entities = result.entities;
          _detectedLanguage = result.languageMode;
          _classification = classification;
          _synthesizedText = null;
          _errorMessage = null;
          _loading = false;
        });
      } else {
        final pdfResult = await DocumentService.analyzePdf(filePath: filePath, threshold: threshold);
        final classification = await RedactionService.classify(pdfResult.fullText, filename: filename)
            .catchError((_) => DocumentClassification(documentType: 'unknown', confidence: 0, autoTemplate: ''));
        if (!mounted) return;
        _textController.text = pdfResult.fullText;
        setState(() {
          _lastPdfPath = filePath;
          _lastImagePath = null;
          _lastOcrResult = null;
          _lastFilename = filename;
          _entities = pdfResult.entities;
          _detectedLanguage = LanguageMode.english;
          _classification = classification;
          _synthesizedText = null;
          _errorMessage = null;
          _loading = false;
        });
      }
      if (_entities.isNotEmpty) {
        LocalStatsService.recordSession(_entities.length);
      }
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Analyzed $filename (${_entities.length} entities)')),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _errorMessage = e.toString();
        _loading = false;
      });
    }
  }

  Future<void> _onImagePressed() async {
    final picker = ImagePicker();
    bool serverHindiOcr = false;

    final choice = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: const Color(0xFF121212),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              SwitchListTile(
                title: const Text('Hindi / Devanagari OCR (server)', style: TextStyle(color: Colors.white, fontSize: 14)),
                subtitle: const Text('Use server Tesseract for Hindi & mixed images', style: TextStyle(color: Colors.white54, fontSize: 11)),
                value: serverHindiOcr,
                activeThumbColor: const Color(0xFFF5C400),
                onChanged: (v) => setModalState(() => serverHindiOcr = v),
              ),
              const Divider(color: Colors.white12, height: 1),
              ListTile(
                leading: const Icon(Icons.camera_alt, color: Colors.white),
                title: const Text('Take photo', style: TextStyle(color: Colors.white)),
                onTap: () => Navigator.pop(ctx, 'camera'),
              ),
              ListTile(
                leading: const Icon(Icons.photo_library, color: Colors.white),
                title: const Text('Choose from library', style: TextStyle(color: Colors.white)),
                onTap: () => Navigator.pop(ctx, 'gallery'),
              ),
              ListTile(
                leading: const Icon(Icons.folder_open, color: Colors.white),
                title: const Text('Browse files (e.g. Downloads)', style: TextStyle(color: Colors.white)),
                onTap: () => Navigator.pop(ctx, 'files'),
              ),
            ],
          ),
        ),
      ),
    );
    if (choice == null) return;

    String? imagePath;
    if (choice == 'files') {
      final result = await FilePicker.platform.pickFiles(type: FileType.image);
      if (result == null || result.files.single.path == null) return;
      imagePath = result.files.single.path!;
    } else {
      final picked = await picker.pickImage(
        source: choice == 'camera' ? ImageSource.camera : ImageSource.gallery,
        imageQuality: 90,
      );
      if (picked == null) return;
      imagePath = picked.path;
    }

    if (!mounted) return;
    final resolvedImagePath = imagePath;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(serverHindiOcr ? 'Running server Hindi OCR…' : 'Reading text from image…')),
    );

    try {
      if (serverHindiOcr) {
        final threshold = context.read<RulesProvider>().threshold;
        final result = await DocumentService.ocrAndAnalyzeHindiDocument(
          filePath: resolvedImagePath,
          threshold: threshold,
        );
        if (!mounted) return;
        setState(() {
          _lastOcrResult = null;
          _lastImagePath = resolvedImagePath;
          _lastPdfPath = null;
          _lastFilename = File(resolvedImagePath).uri.pathSegments.last;
          _entities = result.entities;
          _detectedLanguage = result.languageMode;
          _synthesizedText = null;
        });
        _textController.text = result.text;
        if (result.text.trim().isEmpty) {
          ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('No text found in image')));
        }
        return;
      }

      final ocrResult = await OcrService.extractWithBoxes(resolvedImagePath);
      if (!mounted) return;
      setState(() {
        _lastOcrResult = ocrResult;
        _lastImagePath = resolvedImagePath;
        _lastPdfPath = null;
        _lastFilename = File(resolvedImagePath).uri.pathSegments.last;
        _synthesizedText = null;
      });
      if (ocrResult.fullText.trim().isEmpty) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('No text found — you can still redact faces on this image')),
        );
        return;
      }
      _textController.text = ocrResult.fullText;
      _onTextChanged(ocrResult.fullText);
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('OCR failed: $e')));
    }
  }

  Future<void> _onRedactImagePressed() async {
    if (_lastImagePath == null) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Scan or pick an image first')));
      return;
    }

    final action = await showModalBottomSheet<String>(
      context: context,
      backgroundColor: const Color(0xFF121212),
      builder: (ctx) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (_lastOcrResult != null && _entities.isNotEmpty)
              ListTile(
                leading: const Icon(Icons.text_fields, color: Color(0xFFF5C400)),
                title: const Text('Redact PII text (on-device)', style: TextStyle(color: Colors.white)),
                subtitle: const Text('Draws black boxes over detected text', style: TextStyle(color: Colors.white54, fontSize: 12)),
                onTap: () => Navigator.pop(ctx, 'text'),
              ),
            ListTile(
              leading: const Icon(Icons.blur_on, color: Color(0xFFF5C400)),
              title: const Text('Blur faces (server)', style: TextStyle(color: Colors.white)),
              subtitle: const Text('Detects and blurs faces on IDs & photos', style: TextStyle(color: Colors.white54, fontSize: 12)),
              onTap: () => Navigator.pop(ctx, 'face_blur'),
            ),
            ListTile(
              leading: const Icon(Icons.face_retouching_off, color: Color(0xFFF5C400)),
              title: const Text('Blackout faces (server)', style: TextStyle(color: Colors.white)),
              subtitle: const Text('Solid black box over detected faces', style: TextStyle(color: Colors.white54, fontSize: 12)),
              onTap: () => Navigator.pop(ctx, 'face_black'),
            ),
          ],
        ),
      ),
    );
    if (action == null || !mounted) return;

    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Redacting image…')));
    final auth = context.read<AuthProvider>();
    final rulesProvider = context.read<RulesProvider>();

    try {
      late final Uint8List redactedBytes;
      if (action == 'text') {
        redactedBytes = await ImageRedactionService.redact(
          imagePath: _lastImagePath!,
          ocrResult: _lastOcrResult!,
          entities: _visibleEntities(rulesProvider),
          fullText: _textController.text,
        );
      } else {
        final mode = action == 'face_black' ? 'black' : 'blur';
        redactedBytes = await DocumentService.redactImageFacesDownload(
          imagePath: _lastImagePath!,
          mode: mode,
        );
      }

      final tempDir = await getTemporaryDirectory();
      final outFile = File('${tempDir.path}/ciphera_redacted_${DateTime.now().millisecondsSinceEpoch}.png');
      await outFile.writeAsBytes(redactedBytes);

      if (!auth.isGuest) {
        _logAuditRun(
          name: _lastFilename ?? 'Scanned image',
          size: '${(redactedBytes.length / 1024).toStringAsFixed(1)} KB',
          entities: _visibleEntities(rulesProvider),
        );
      }

      if (!mounted) return;
      final box = context.findRenderObject() as RenderBox?;
      final origin = box != null ? box.localToGlobal(Offset.zero) & box.size : const Rect.fromLTWH(0, 0, 100, 100);
      await Share.shareXFiles(
        [XFile(outFile.path)],
        text: 'Ciphera redacted image',
        sharePositionOrigin: origin,
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Redaction failed: $e')));
    }
  }

  Future<void> _onRedactPdfPressed() async {
    if (_lastPdfPath == null) return;
    final auth = context.read<AuthProvider>();
    if (auth.isGuest) {
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('Sign up to export redacted PDFs')));
      return;
    }

    final rulesProvider = context.read<RulesProvider>();
    ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Redacting PDF on server…')));

    try {
      final result = await DocumentService.redactPdf(
        filePath: _lastPdfPath!,
        threshold: rulesProvider.threshold,
        entityTypes: rulesProvider.enabledBackendEntityTypesCsv,
      );

      final tempDir = await getTemporaryDirectory();
      final base = (_lastFilename ?? 'document.pdf').replaceAll(RegExp(r'\.pdf$', caseSensitive: false), '');
      final outFile = File('${tempDir.path}/${base}_redacted.pdf');
      await outFile.writeAsBytes(result.bytes);

      _logAuditRun(
        name: _lastFilename ?? 'document.pdf',
        size: '${(result.bytes.length / 1024).toStringAsFixed(1)} KB',
        entities: _visibleEntities(rulesProvider),
      );

      if (!mounted) return;
      final box = context.findRenderObject() as RenderBox?;
      final origin = box != null ? box.localToGlobal(Offset.zero) & box.size : const Rect.fromLTWH(0, 0, 100, 100);
      await Share.shareXFiles(
        [XFile(outFile.path)],
        text: 'Ciphera redacted PDF (${result.entitiesFound} entities across ${result.pagesProcessed} pages)',
        sharePositionOrigin: origin,
      );
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('PDF redaction failed: $e')));
    }
  }

  Future<void> _runAnalysis(String text) async {
    if (text.trim().isEmpty) {
      setState(() {
        _entities = [];
        _classification = null;
        _synthesizedText = null;
        _errorMessage = null;
        _rejectedKeys.clear();
      });
      return;
    }
    setState(() => _loading = true);
    final rulesProvider = context.read<RulesProvider>();
    final threshold = rulesProvider.threshold;
    try {
      final mode = await LanguageService.detect(text);
      final results = await Future.wait([
        RedactionService.analyze(text, threshold: threshold, languageMode: mode),
        RedactionService.classify(text, filename: _lastFilename ?? '').catchError(
          (_) => DocumentClassification(documentType: 'unknown', confidence: 0, autoTemplate: ''),
        ),
      ]);

      var entities = results[0] as List<DetectedEntity>;
      final classification = results[1] as DocumentClassification;

      if (rulesProvider.mlScoringEnabled && entities.isNotEmpty) {
        try {
          entities = await RedactionService.scoreEntities(
            entities: entities,
            documentText: text,
            documentType: classification.documentType,
            threshold: threshold,
          );
        } catch (_) {
          // Keep pipeline entities if ML scoring fails or is unavailable.
        }
      }

      String? synthText;
      if (_syntheticMode) {
        try {
          final synth = await RedactionService.synthesize(text, threshold: threshold);
          synthText = synth.synthesizedText;
        } catch (_) {}
      }

      if (!mounted) return;
      setState(() {
        _entities = entities;
        _detectedLanguage = mode;
        _classification = classification;
        _synthesizedText = synthText;
        _errorMessage = null;
        _loading = false;
      });
      if (entities.isNotEmpty) {
        LocalStatsService.recordSession(entities.length);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _errorMessage = e.toString();
        _loading = false;
      });
    }
  }

  Future<void> _toggleSyntheticMode(bool enabled) async {
    setState(() {
      _syntheticMode = enabled;
      if (enabled) _previewMode = true;
    });
    if (enabled && _textController.text.trim().isNotEmpty && _synthesizedText == null) {
      final threshold = context.read<RulesProvider>().threshold;
      try {
        final res = await RedactionService.synthesize(_textController.text, threshold: threshold);
        if (!mounted) return;
        setState(() => _synthesizedText = res.synthesizedText);
      } catch (e) {
        if (!mounted) return;
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('Synthetic generation failed: $e')));
      }
    }
  }

  void _logAuditRun({
    required String name,
    required String size,
    required List<DetectedEntity> entities,
  }) {
    final activeEntities = entities
        .where((e) => !_rejectedKeys.contains('${e.start}-${e.end}-${e.entityType}'))
        .toList();
    final rules = activeEntities.map((e) => e.entityType).toSet().toList();
    DashboardService.logRun(
      name: name,
      size: size,
      entitiesDiscovered: activeEntities.length,
      rulesApplied: rules,
    ).catchError((_) {});
  }

  List<DetectedEntity> _visibleEntities(RulesProvider rulesProvider) {
    return _entities.where((e) => rulesProvider.isEnabled(e.entityType)).toList();
  }

  String _currentDisplayText(RulesProvider rulesProvider) {
    if (_previewMode && _syntheticMode && _synthesizedText != null) {
      return _synthesizedText!;
    }
    final tokens = buildTokenStream(_textController.text, _visibleEntities(rulesProvider));
    final buffer = StringBuffer();
    for (final t in tokens) {
      final rejected = t.isEntity && _rejectedKeys.contains(_keyFor(t));
      if (t.isEntity && _previewMode && !rejected) {
        buffer.write(maskedReplacement(t.type, t.value));
      } else {
        buffer.write(t.value);
      }
    }
    return buffer.toString();
  }

  Future<void> _onCopyPressed(RulesProvider rulesProvider, bool isGuest) async {
    final text = _currentDisplayText(rulesProvider);
    if (text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Nothing to copy yet')));
      return;
    }
    await Clipboard.setData(ClipboardData(text: text));
    if (!isGuest && _previewMode) {
      _logAuditRun(
        name: _lastFilename ?? 'Clipboard text',
        size: '${text.length} chars',
        entities: _visibleEntities(rulesProvider),
      );
    }
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(_previewMode ? 'Redacted text copied' : 'Text copied')),
    );
  }

  Future<void> _onExportPressed(bool isGuest, RulesProvider rulesProvider) async {
    if (isGuest) {
      ScaffoldMessenger.of(context)
          .showSnackBar(const SnackBar(content: Text('Sign up to export redacted documents')));
      return;
    }
    final text = _currentDisplayText(rulesProvider);
    if (text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Nothing to export yet')));
      return;
    }
    _logAuditRun(
      name: _lastFilename ?? 'Exported text',
      size: '${text.length} chars',
      entities: _visibleEntities(rulesProvider),
    );
    final box = context.findRenderObject() as RenderBox?;
    final origin = box != null ? box.localToGlobal(Offset.zero) & box.size : const Rect.fromLTWH(0, 0, 100, 100);
    await Share.share(text, subject: 'Ciphera redacted document', sharePositionOrigin: origin);
  }

  void _openEntityModal(RedactToken t) {
    final key = _keyFor(t);
    final isRejected = _rejectedKeys.contains(key);
    showModalBottomSheet(
      context: context,
      backgroundColor: const Color(0xFF121212),
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(16))),
      builder: (ctx) {
        return Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(t.type.toUpperCase(),
                  style: const TextStyle(color: Color(0xFFF5C400), fontSize: 12, letterSpacing: 1)),
              const SizedBox(height: 8),
              Text(t.value, style: const TextStyle(color: Colors.white, fontSize: 16)),
              if (t.score != null) ...[
                const SizedBox(height: 4),
                Text('Confidence: ${(t.score! * 100).toStringAsFixed(0)}%',
                    style: const TextStyle(color: Colors.white54, fontSize: 12)),
              ],
              const SizedBox(height: 20),
              SizedBox(
                width: double.infinity,
                child: ElevatedButton(
                  style: ElevatedButton.styleFrom(
                    backgroundColor: isRejected ? const Color(0xFFF5C400) : Colors.white.withValues(alpha: 0.08),
                  ),
                  onPressed: () {
                    setState(() {
                      if (isRejected) {
                        _rejectedKeys.remove(key);
                      } else {
                        _rejectedKeys.add(key);
                      }
                    });
                    Navigator.pop(ctx);
                  },
                  child: Text(
                    isRejected ? 'Re-approve as PII' : 'Reject — treat as normal text',
                    style: TextStyle(color: isRejected ? Colors.black : Colors.white),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }

  void _disposeRecognizers() {
    for (final r in _recognizers) {
      r.dispose();
    }
    _recognizers.clear();
  }

  List<TextSpan> _buildSpans(List<RedactToken> tokens) {
    _disposeRecognizers();
    if (_previewMode && _syntheticMode && _synthesizedText != null) {
      return [
        TextSpan(
          text: _synthesizedText!,
          style: const TextStyle(color: Color(0xFF4ade80), fontSize: 13),
        ),
      ];
    }
    return tokens.map((t) {
      if (!t.isEntity) {
        return TextSpan(text: t.value, style: const TextStyle(color: Colors.white, fontSize: 13));
      }
      final isRejected = _rejectedKeys.contains(_keyFor(t));
      final recognizer = TapGestureRecognizer()..onTap = () => _openEntityModal(t);
      _recognizers.add(recognizer);

      if (isRejected) {
        return TextSpan(
          text: t.value,
          style: const TextStyle(color: Colors.white54, fontSize: 13),
          recognizer: recognizer,
        );
      }

      final color = colorForEntityType(t.type);
      final display = _previewMode ? maskedReplacement(t.type, t.value) : t.value;
      return TextSpan(
        text: display,
        style: TextStyle(
          color: color,
          backgroundColor: color.withValues(alpha: 0.18),
          fontSize: 13,
          fontWeight: FontWeight.w600,
        ),
        recognizer: recognizer,
      );
    }).toList();
  }

  @override
  void dispose() {
    _disposeRecognizers();
    _debounce?.cancel();
    _textController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthProvider>();
    final rulesProvider = context.watch<RulesProvider>();
    final visibleEntities = _visibleEntities(rulesProvider);
    final tokens = buildTokenStream(_textController.text, visibleEntities);
    final entityCount =
        tokens.where((t) => t.isEntity && !_rejectedKeys.contains(_keyFor(t))).length;
    final docType = _classification?.documentType ?? 'unknown';

    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(18),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('REDACT',
                      style: TextStyle(fontSize: 24, fontWeight: FontWeight.w900, color: Colors.white)),
                  Flexible(
                    child: Wrap(
                      spacing: 6,
                      runSpacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        if (_loading)
                          const SizedBox(
                            width: 14,
                            height: 14,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          ),
                        if (docType != 'unknown')
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                            decoration: BoxDecoration(
                              color: const Color(0xFFF5C400).withValues(alpha: 0.15),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: Text(docType.toUpperCase(),
                                style: const TextStyle(color: Color(0xFFF5C400), fontSize: 11)),
                          ),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                          decoration: BoxDecoration(
                            color: const Color(0xFF4ade80).withValues(alpha: 0.15),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text('$entityCount entities',
                              style: const TextStyle(color: Color(0xFF4ade80), fontSize: 11)),
                        ),
                        Container(
                          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.06),
                            borderRadius: BorderRadius.circular(8),
                          ),
                          child: Text(
                            switch (_detectedLanguage) {
                              LanguageMode.hindi => 'हिंदी',
                              LanguageMode.mixed => 'MIXED',
                              LanguageMode.english => 'EN',
                            },
                            style: const TextStyle(color: Colors.white54, fontSize: 11),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              if (auth.isGuest)
                Container(
                  margin: const EdgeInsets.only(top: 10),
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF5C400).withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(6),
                  ),
                  child: const Text('Guest session · sign up to export',
                      style: TextStyle(color: Color(0xFFF5C400), fontSize: 11)),
                ),
              const SizedBox(height: 12),
              TextField(
                controller: _textController,
                onChanged: _onTextChanged,
                maxLines: 5,
                style: const TextStyle(color: Colors.white, fontSize: 13),
                decoration: InputDecoration(
                  hintText: 'Paste or type text to detect PII…',
                  hintStyle: const TextStyle(color: Colors.white38),
                  filled: true,
                  fillColor: Colors.white.withValues(alpha: 0.03),
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(8),
                    borderSide: BorderSide(color: Colors.white.withValues(alpha: 0.07)),
                  ),
                ),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  IconButton(
                    onPressed: _onUploadPressed,
                    icon: const Icon(Icons.upload_file, color: Color(0xFFF5C400), size: 20),
                    tooltip: 'Upload file or PDF',
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(),
                  ),
                  const SizedBox(width: 12),
                  IconButton(
                    onPressed: _onImagePressed,
                    icon: const Icon(Icons.camera_alt_outlined, color: Color(0xFFF5C400), size: 20),
                    tooltip: 'Scan image',
                    padding: EdgeInsets.zero,
                    constraints: const BoxConstraints(),
                  ),
                  const SizedBox(width: 12),
                  const Text('Preview', style: TextStyle(color: Colors.white70, fontSize: 12)),
                  Switch(
                    value: _previewMode,
                    activeThumbColor: const Color(0xFFF5C400),
                    onChanged: (v) => setState(() => _previewMode = v),
                  ),
                  const SizedBox(width: 4),
                  FilterChip(
                    label: const Text('Synthetic', style: TextStyle(fontSize: 11)),
                    selected: _syntheticMode,
                    selectedColor: const Color(0xFFF5C400).withValues(alpha: 0.25),
                    checkmarkColor: const Color(0xFFF5C400),
                    labelStyle: TextStyle(color: _syntheticMode ? const Color(0xFFF5C400) : Colors.white54),
                    backgroundColor: Colors.white.withValues(alpha: 0.05),
                    onSelected: _toggleSyntheticMode,
                  ),
                ],
              ),
              if (_errorMessage != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Text(_errorMessage!, style: const TextStyle(color: Color(0xFFB91C1C), fontSize: 12)),
                ),
              Expanded(
                child: Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.03),
                    border: Border.all(color: Colors.white.withValues(alpha: 0.07)),
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: SingleChildScrollView(
                    child: SelectableText.rich(TextSpan(children: _buildSpans(tokens))),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              if (_lastImagePath != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: _onRedactImagePressed,
                      icon: const Icon(Icons.image, color: Color(0xFFF5C400), size: 18),
                      label: const Text('Redact & share image', style: TextStyle(color: Color(0xFFF5C400))),
                      style: OutlinedButton.styleFrom(side: const BorderSide(color: Color(0xFFF5C400))),
                    ),
                  ),
                ),
              if (_lastPdfPath != null)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: _onRedactPdfPressed,
                      icon: const Icon(Icons.picture_as_pdf, color: Color(0xFFF5C400), size: 18),
                      label: const Text('Redact & share PDF', style: TextStyle(color: Color(0xFFF5C400))),
                      style: OutlinedButton.styleFrom(side: const BorderSide(color: Color(0xFFF5C400))),
                    ),
                  ),
                ),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => _onCopyPressed(rulesProvider, auth.isGuest),
                      style: OutlinedButton.styleFrom(side: BorderSide(color: Colors.white.withValues(alpha: 0.2))),
                      child: const Text('Copy', style: TextStyle(color: Colors.white)),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => _onExportPressed(auth.isGuest, rulesProvider),
                      style: OutlinedButton.styleFrom(
                        side: BorderSide(
                          color: auth.isGuest ? Colors.white.withValues(alpha: 0.1) : Colors.white.withValues(alpha: 0.3),
                        ),
                      ),
                      child: Text('Export',
                          style: TextStyle(color: auth.isGuest ? Colors.white.withValues(alpha: 0.4) : Colors.white)),
                    ),
                  ),
                ],
              ),
              TextButton(
                onPressed: () => auth.logout(),
                child: const Text('Logout', style: TextStyle(color: Colors.white38)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}