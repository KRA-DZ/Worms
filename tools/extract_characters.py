"""Extract the approved 6×3 character sheet. Usage: python tools/extract_characters.py sheet.png"""
import argparse
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

# Grid lines in the reference sheet; scale to the input's native resolution.
X = [10, 326, 610, 888, 1175, 1471, 1764]
Y = [14, 310, 586, 874]
SELECTED = ('B1', 'D2', 'D3', 'E2', 'E3', 'F1', 'F3')
DEST = Path(__file__).resolve().parents[1] / 'public/assets/characters'


def extract(sheet, code):
    column, row = ord(code[0]) - ord('A'), int(code[1]) - 1
    sx, sy = sheet.width / 1774, sheet.height / 887
    cell = sheet.crop((round((X[column] + 4) * sx), round((Y[row] + 4) * sy),
                       round((X[column + 1] - 4) * sx), round((Y[row + 1] - 4) * sy)))
    pixels = np.asarray(cell, dtype=np.int16)
    beige = np.median(pixels[:, -3:], axis=(0, 1))
    background = np.max(np.abs(pixels - beige), axis=2) < 42
    # Ground shadows are muted rose. Only admit them to the flood at floor level.
    r, g, b = pixels.transpose(2, 0, 1)
    floor = np.arange(cell.height)[:, None] > cell.height * .87
    background |= floor & (r > 124) & (r < 207) & (r - g > 15) & (r - g < 61) & (abs(g - b) < 24)
    border = np.zeros_like(background)
    border[[0, -1], :] = True
    border[:, [0, -1]] = True
    outside = ndimage.binary_propagation(border & background, mask=background)
    labels, count = ndimage.label(~outside, structure=np.ones((3, 3)))
    if not count:
        raise ValueError(f'No silhouette found in {code}')
    sizes = np.bincount(labels.ravel())
    body = labels == (np.argmax(sizes[1:]) + 1)
    cropped = cell.convert('RGBA')
    cropped.putalpha(Image.fromarray(body.astype('uint8') * 255))
    cropped = cropped.crop(cropped.getbbox())
    cropped.thumbnail((124, 124), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', (128, 128))
    canvas.paste(cropped, ((128 - cropped.width) // 2, 126 - cropped.height))
    return canvas


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sheet', type=Path)
    parser.add_argument('--output', type=Path, default=DEST)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with Image.open(args.sheet) as source:
        sheet = source.convert('RGB')
        for code in SELECTED:
            extract(sheet, code).save(args.output / f'{code}.png')
