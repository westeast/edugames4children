import { chromium } from 'playwright';

const app = await chromium.launch();
const page = await app.newPage();

let errors = [];
page.on('pageerror', err => {
  errors.push(err.message);
});

await page.goto('http://localhost:8765/templerun/index.html');
await new Promise(r => setTimeout(r, 3000));

// Click the PLAY button to start the game
await page.evaluate(() => {
  const playBtn = document.querySelector('.play-button') ||
                  document.querySelector('[class*="play"]');
  if (playBtn) {
    playBtn.click();
  } else {
    const allElements = document.querySelectorAll('*');
    for (const el of allElements) {
      if ((el.textContent || '').includes('PLAY')) {
        el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        break;
      }
    }
  }
});

// Wait for game to start and run for a bit
await new Promise(r => setTimeout(r, 3000));

const screen1 = await page.screenshot({ path: 'templerun/screenshot-running-1.png', type: 'jpeg' });

// Extract detailed track piece data using instance positions (instances have independent transforms)
const trackData = await page.evaluate(() => {
  let state = window.state;
  if (!state) return 'No state found';

  let summary = `Game phase: ${state.gamePhase || 'unknown'}\n`;
  summary += `Player Z: ${(state.playerZ || 0).toFixed(2)}\n`;
  summary += `Run speed: ${(state.runSpeed || 0).toFixed(2)}\n`;

  const pieces = state.trackPieces;
  if (pieces) {
    summary += `Pieces count: ${pieces.length}\n`;

    // Read instance positions for the first few pieces
    for (let i = Math.min(5, pieces.length - 1); i >= 0; i--) {
      const p = pieces[i];
      if (p && p._instances && p._instances.length > 0) {
        const inst = p._instances[0];
        summary += `Piece[${i}]: instancePos=[${inst.position.x.toFixed(3)}, ${inst.position.y.toFixed(3)}, ${inst.position.z.toFixed(3)}] type=${p._pieceType || '?'} len=${p._pieceLength?.toFixed(2) || '?'}\n`;
      } else {
        summary += `Piece[${i}]: no instances, _worldPos=[${p._worldPos?.x.toFixed(3) || 0}, ${p._worldPos?.y?.toFixed(3) || 0}, ${p._worldPos?.z.toFixed(3) || 0}] type=${p._pieceType || '?'}\n`;
      }
    }

    // Check for gaps between consecutive pieces using END-to-START measurement.
    // Each piece starts at its instance position and extends along the path by _pieceLength.
    // The next piece should start exactly where the previous one ends (gap = 0).
    let gapSummary = '';
    for (let i = 1; i < Math.min(pieces.length, 25); i++) {
      const curr = pieces[i];
      const prev = pieces[i - 1];
      if (curr && prev) {
        // Get previous piece's end position along the path
        let px, pz;

        if (prev._instances && prev._instances.length > 0) {
          px = prev._instances[0].position.x;
          pz = prev._instances[0].position.z;
        } else {
          px = prev._worldPos?.x || 0;
          pz = prev._worldPos?.z || 0;
        }

        const len = (prev._pieceLength || 5.12);

        // Get current piece's start position
        let cx, cz;

        if (curr._instances && curr._instances.length > 0) {
          cx = curr._instances[0].position.x;
          cz = curr._instances[0].position.z;
        } else {
          cx = curr._worldPos?.x || 0;
          cz = curr._worldPos?.z || 0;
        }

        // The previous piece extends from (px,pz) along its heading for `len` units.
        // But since pieces are rotated, the end position is NOT simply px+len or pz+len.
        // Instead, we need to check: does curr.start == prev.end?
        // Since Babylon.js instances have their own transforms, let's compute distance
        // from current start to previous piece's last point.

        // Actually, the simplest test: measure the gap between consecutive pieces' positions.
        // If they're contiguous, the next piece should start at exactly the end of the previous.
        const dx = cx - px;
        const dz = cz - pz;
        const dist = Math.sqrt(dx * dx + dz * dz);

        // The expected distance is the length of the previous piece (since it extends from its start)
        gapSummary += `Gap(${i-1}→${i}): ${dist.toFixed(2)} units, prevLen=${len.toFixed(2)}, ratio=${(dist / len).toFixed(3)}\n`;
      }
    }

    summary += '\nEnd-to-start gaps (should be ~piece length for contiguous):\n' + gapSummary;

    // Also check: does the next piece start at exactly where the previous ends?
    let continuityCheck = '';
    for (let i = 1; i < Math.min(pieces.length, 25); i++) {
      const curr = pieces[i];
      const prev = pieces[i - 1];
      if (curr && prev) {
        let px, pz, cx, cz;

        if (prev._instances && prev._instances.length > 0) {
          px = prev._instances[0].position.x;
          pz = prev._instances[0].position.z;
        } else {
          px = prev._worldPos?.x || 0;
          pz = prev._worldPos?.z || 0;
        }

        if (curr._instances && curr._instances.length > 0) {
          cx = curr._instances[0].position.x;
          cz = curr._instances[0].position.z;
        } else {
          cx = curr._worldPos?.x || 0;
          cz = curr._worldPos?.z || 0;
        }

        const dx = cx - px;
        const dz = cz - pz;
        const dist = Math.sqrt(dx * dx + dz * dz);
        const len = (prev._pieceLength || 5.12);

        // For contiguous pieces: currStart should be at distance `len` from prevStart along the path
        // Since we can't easily compute the curved path, check if dist is approximately equal to len
        const deviation = Math.abs(dist - len) / len;
        if (deviation < 0.15) {
          continuityCheck += `✓ Piece ${i-1}→${i}: CONTIGUOUS (gap=${dist.toFixed(2)}, expected=${len.toFixed(2)}, dev=${(deviation*100).toFixed(1)}%)\n`;
        } else {
          continuityCheck += `✗ Piece ${i-1}→${i}: GAP DETECTED (gap=${dist.toFixed(2)}, expected=${len.toFixed(2)}, dev=${(deviation*100).toFixed(1)}%)\n`;
        }
      }
    }

    summary += '\nContinuity check:\n' + continuityCheck;

    // Check accumulated distance
    summary += `_accumulatedDist: ${(state._accumulatedDist || 0).toFixed(2)}\n`;
    summary += `nextPiecePosition: [${state.nextPiecePosition?.x.toFixed(3)}, 0, ${state.nextPiecePosition?.z.toFixed(3)}]\n`;
    summary += `worldRotationY: ${(state.worldRotationY || 0).toFixed(4)} rad\n`;
  } else {
    summary += 'No trackPieces array found\n';
  }

  return summary;
});

console.log('\n=== Track Data ===');
console.log(trackData);

// Wait more for the track to extend further (if game is playing)
await new Promise(r => setTimeout(r, 5000));

const screen2 = await page.screenshot({ path: 'templerun/screenshot-running-2.png', type: 'jpeg' });

// Get updated info after waiting
const trackData2 = await page.evaluate(() => {
  let state = window.state;
  if (!state) return 'No state found';

  let summary = `Game phase: ${state.gamePhase || 'unknown'}\n`;
  summary += `Player Z: ${(state.playerZ || 0).toFixed(2)}\n`;
  summary += `Run speed: ${(state.runSpeed || 0).toFixed(2)}\n`;

  const pieces = state.trackPieces;
  if (pieces) {
    summary += `Pieces count: ${pieces.length}\n`;

    // Read instance positions for the first few pieces
    for (let i = Math.min(5, pieces.length - 1); i >= 0; i--) {
      const p = pieces[i];
      if (p && p._instances && p._instances.length > 0) {
        const inst = p._instances[0];
        summary += `Piece[${i}]: instancePos=[${inst.position.x.toFixed(3)}, ${inst.position.y.toFixed(3)}, ${inst.position.z.toFixed(3)}] type=${p._pieceType || '?'} len=${p._pieceLength?.toFixed(2) || '?'}\n`;
      } else {
        summary += `Piece[${i}]: no instances, _worldPos=[${p._worldPos?.x.toFixed(3) || 0}, ${p._worldPos?.y?.toFixed(3) || 0}, ${p._worldPos?.z.toFixed(3) || 0}] type=${p._pieceType || '?'}\n`;
      }
    }

    // Check for gaps between consecutive pieces using END-to-START measurement.
    let gapSummary = '';
    for (let i = 1; i < Math.min(pieces.length, 25); i++) {
      const curr = pieces[i];
      const prev = pieces[i - 1];
      if (curr && prev) {
        // Get previous piece's start position
        let px, pz;

        if (prev._instances && prev._instances.length > 0) {
          px = prev._instances[0].position.x;
          pz = prev._instances[0].position.z;
        } else {
          px = prev._worldPos?.x || 0;
          pz = prev._worldPos?.z || 0;
        }

        const len = (prev._pieceLength || 5.12);

        // Get current piece's start position
        let cx, cz;

        if (curr._instances && curr._instances.length > 0) {
          cx = curr._instances[0].position.x;
          cz = curr._instances[0].position.z;
        } else {
          cx = curr._worldPos?.x || 0;
          cz = curr._worldPos?.z || 0;
        }

        const dx = cx - px;
        const dz = cz - pz;
        const dist = Math.sqrt(dx * dx + dz * dz);

        gapSummary += `Gap(${i-1}→${i}): ${dist.toFixed(2)} units, prevLen=${len.toFixed(2)}, ratio=${(dist / len).toFixed(3)}\n`;
      }
    }

    summary += '\nEnd-to-start gaps (should be ~piece length for contiguous):\n' + gapSummary;

    // Also check: does the next piece start at exactly where the previous ends?
    let continuityCheck = '';
    for (let i = 1; i < Math.min(pieces.length, 25); i++) {
      const curr = pieces[i];
      const prev = pieces[i - 1];
      if (curr && prev) {
        let px, pz, cx, cz;

        if (prev._instances && prev._instances.length > 0) {
          px = prev._instances[0].position.x;
          pz = prev._instances[0].position.z;
        } else {
          px = prev._worldPos?.x || 0;
          pz = prev._worldPos?.z || 0;
        }

        if (curr._instances && curr._instances.length > 0) {
          cx = curr._instances[0].position.x;
          cz = curr._instances[0].position.z;
        } else {
          cx = curr._worldPos?.x || 0;
          cz = curr._worldPos?.z || 0;
        }

        const dx = cx - px;
        const dz = cz - pz;
        const dist = Math.sqrt(dx * dx + dz * dz);
        const len = (prev._pieceLength || 5.12);

        // For contiguous pieces: currStart should be at distance `len` from prevStart along the path
        const deviation = Math.abs(dist - len) / len;
        if (deviation < 0.15) {
          continuityCheck += `✓ Piece ${i-1}→${i}: CONTIGUOUS (gap=${dist.toFixed(2)}, expected=${len.toFixed(2)}, dev=${(deviation*100).toFixed(1)}%)\n`;
        } else {
          continuityCheck += `✗ Piece ${i-1}→${i}: GAP DETECTED (gap=${dist.toFixed(2)}, expected=${len.toFixed(2)}, dev=${(deviation*100).toFixed(1)}%)\n`;
        }
      }
    }

    summary += '\nContinuity check:\n' + continuityCheck;

    // Check accumulated distance
    summary += `_accumulatedDist: ${(state._accumulatedDist || 0).toFixed(2)}\n`;
    summary += `nextPiecePosition: [${state.nextPiecePosition?.x.toFixed(3)}, 0, ${state.nextPiecePosition?.z.toFixed(3)}]\n`;
    summary += `worldRotationY: ${(state.worldRotationY || 0).toFixed(4)} rad\n`;
  } else {
    summary += 'No trackPieces array found\n';
  }

  return summary;
});

console.log('\n=== Track Data (after waiting) ===');
console.log(trackData2);

const screen3 = await page.screenshot({ path: 'templerun/screenshot-running-3.png', type: 'jpeg' });

if (errors.length > 0) {
  console.log('\n=== Page Errors ===');
  for (const err of errors) {
    console.log(err);
  }
}

await app.close();
