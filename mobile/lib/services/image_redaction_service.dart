import 'dart:io';
import 'dart:typed_data';

import 'package:image/image.dart' as img;

import '../models/entity.dart';
import 'ocr_service.dart';

class ImageRedactionService {
  static Future<Uint8List> redact({
    required String imagePath,
    required OcrResult ocrResult,
    required List<DetectedEntity> entities,
    required String fullText,
  }) async {
    final bytes = await File(imagePath).readAsBytes();
    final image = img.decodeImage(bytes);
    if (image == null) throw Exception('Could not decode image');

    for (final entity in entities) {
      final start = entity.start.clamp(0, fullText.length).toInt();
      final end = entity.end.clamp(start, fullText.length).toInt();
      final piiText = fullText.substring(start, end).trim();
      if (piiText.isEmpty) continue;

      for (final block in ocrResult.blocks) {
        final blockText = block.text.trim();
        if (blockText.isEmpty ||
            (!blockText.contains(piiText) && !piiText.contains(blockText))) {
          continue;
        }

        final left = block.rect.left.floor().clamp(0, image.width - 1).toInt();
        final top = block.rect.top.floor().clamp(0, image.height - 1).toInt();
        final right = block.rect.right.ceil().clamp(left + 1, image.width).toInt();
        final bottom = block.rect.bottom.ceil().clamp(top + 1, image.height).toInt();

        img.fillRect(
          image,
          x1: left,
          y1: top,
          x2: right - 1,
          y2: bottom - 1,
          color: img.ColorRgb8(0, 0, 0),
        );
      }
    }

    return Uint8List.fromList(img.encodePng(image));
  }
}
