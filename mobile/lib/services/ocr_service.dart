import 'dart:io';
import 'dart:ui';
import 'package:google_mlkit_text_recognition/google_mlkit_text_recognition.dart';

class OcrTextBlock {
  final String text;
  final Rect rect;

  const OcrTextBlock({required this.text, required this.rect});
}

class OcrResult {
  final String fullText;
  final List<OcrTextBlock> blocks;

  const OcrResult({required this.fullText, this.blocks = const []});
}

class OcrService {
  static Future<String> extractText(String imagePath) async {
    final result = await extractWithBoxes(imagePath);
    return result.fullText;
  }

  static Future<OcrResult> extractWithBoxes(String imagePath) async {
    final recognizer = TextRecognizer(script: TextRecognitionScript.latin);
    try {
      final inputImage = InputImage.fromFile(File(imagePath));
      final result = await recognizer.processImage(inputImage);

      final blocks = result.blocks.map((block) {
        final rect = Rect.fromLTRB(
          block.boundingBox.left,
          block.boundingBox.top,
          block.boundingBox.right,
          block.boundingBox.bottom,
        );
        return OcrTextBlock(text: block.text, rect: rect);
      }).toList();

      return OcrResult(fullText: result.text, blocks: blocks);
    } finally {
      await recognizer.close();
    }
  }
}