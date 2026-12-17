/* Chimera's only Premiere entry point. Data crosses the bridge as JSON, never source code. */
var Chimera = (function () {
    var TICKS = 254016000000;
    function stringify(value) {
        if (value === null || value === undefined) return 'null';
        if (typeof value === 'string') return '"' + value.replace(/[\\"\u0000-\u001f\u2028\u2029]/g, function (c) { return '\\u' + ('0000' + c.charCodeAt(0).toString(16)).slice(-4); }) + '"';
        if (typeof value === 'number') return isFinite(value) ? String(value) : 'null';
        if (typeof value === 'boolean') return String(value);
        var out = [], i;
        if (value instanceof Array) { for (i = 0; i < value.length; i++) out.push(stringify(value[i])); return '[' + out.join(',') + ']'; }
        for (i in value) if (value.hasOwnProperty(i)) out.push(stringify(i) + ':' + stringify(value[i]));
        return '{' + out.join(',') + '}';
    }
    // Small recursive-descent JSON parser for ExtendScript hosts without JSON.parse.
    function parse(text) {
        var at = 0, depth = 0;
        function ws() { while (/\s/.test(text.charAt(at)) && at < text.length) at++; }
        function value() {
            ws(); if (++depth > 30) throw Error('JSON nesting too deep.');
            var c = text.charAt(at++), out, key, m, start, ch;
            if (c === '"') {
                out = ''; while (at < text.length) { ch = text.charAt(at++); if (ch === '"') { depth--; return out; } if (ch === '\\') { ch = text.charAt(at++); if (ch === 'u') { var hex = text.substr(at, 4); if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw Error('Invalid escape.'); out += String.fromCharCode(parseInt(hex, 16)); at += 4; } else { var escapes = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' }; if (!escapes.hasOwnProperty(ch)) throw Error('Invalid escape.'); out += escapes[ch]; } } else { if (ch.charCodeAt(0) < 32) throw Error('Invalid JSON string.'); out += ch; } } throw Error('Unclosed string.');
            }
            if (c === '{' || c === '[') {
                out = c === '[' ? [] : {}; ws(); var end = c === '[' ? ']' : '}';
                if (text.charAt(at) === end) { at++; depth--; return out; }
                while (true) { if (c === '{') { ws(); if (text.charAt(at) !== '"') throw Error('Invalid object key.'); key = value(); if (key === '__proto__' || key === 'constructor' || key === 'prototype') throw Error('Unsafe object key.'); ws(); if (text.charAt(at++) !== ':') throw Error('Missing colon.'); out[key] = value(); } else out.push(value()); ws(); ch = text.charAt(at++); if (ch === end) break; if (ch !== ',') throw Error('Invalid JSON separator.'); }
                depth--; return out;
            }
            at--; m = text.substr(at).match(/^(?:-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)/);
            if (!m) throw Error('Invalid JSON value.'); at += m[0].length; depth--; return m[0] === 'true' ? true : m[0] === 'false' ? false : m[0] === 'null' ? null : Number(m[0]);
        }
        var result = value(); ws(); if (at !== text.length) throw Error('Extra JSON data.'); return result;
    }
    function seq(args) {
        var s = app.project.activeSequence;
        if (!s) throw Error('Open an active sequence in Premiere.');
        if (args && args.sequenceId && String(s.sequenceID) !== args.sequenceId) throw Error('The active sequence changed. Refresh and select the intended sequence.');
        return s;
    }
    function number(n, minimum) { if (typeof n !== 'number' || !isFinite(n) || n < minimum) throw Error('Invalid time or track number.'); return n; }
    function file(path, extension) { var f = new File(path); if (!f.exists || (extension && f.name.toLowerCase().slice(-extension.length) !== extension)) throw Error('Required ' + extension + ' file is missing.'); return f; }
    function info() {
        var s = seq(), audio = [], video = [], i;
        for (i = 0; i < s.audioTracks.numTracks; i++) audio.push({ index: i, name: s.audioTracks[i].name || 'A' + (i + 1) });
        for (i = 0; i < s.videoTracks.numTracks; i++) video.push({ index: i, name: s.videoTracks[i].name || 'V' + (i + 1), occupied: s.videoTracks[i].clips.numItems > 0, locked: s.videoTracks[i].isLocked ? !!s.videoTracks[i].isLocked() : false });
        return { sequenceId: String(s.sequenceID), name: s.name, width: Number(s.frameSizeHorizontal), height: Number(s.frameSizeVertical), duration: Number(s.end) / TICKS, fps: TICKS / Number(s.timebase), playhead: s.getPlayerPosition().seconds, audio: audio, video: video };
    }
    function exportAudio(args) {
        var s = seq(args), preset = file(args.preset, '.epr'), output = new File(args.path), i, mutes = [], inPoint = s.getInPoint(), outPoint = s.getOutPoint();
        if (output.exists) throw Error('Export path already exists.');
        if (String(s.getExportFileExtension(preset.fsName)).replace(/^\./, '').toLowerCase() !== 'wav') throw Error('Select a Waveform Audio export preset.');
        var start = 0, end = Number(s.end) / TICKS;
        if (args.source === 'selection') {
            var selected = s.getSelection(); if (!selected || !selected.length) throw Error('Select a timeline clip first.');
            start = selected[0].start.seconds; end = selected[0].end.seconds;
            for (i = 1; i < selected.length; i++) { start = Math.min(start, selected[i].start.seconds); end = Math.max(end, selected[i].end.seconds); }
        }
        if (args.source === 'inout') {
            start = number(Number(inPoint), 0); end = number(Number(outPoint), 0);
            if (end > Number(s.end) / TICKS + 0.01) throw Error('Set In and Out within the sequence.');
        }
        if (end <= start) throw Error('The sequence is empty.');
        if (args.track >= s.audioTracks.numTracks || args.track < -1 || args.track % 1 !== 0) throw Error('Audio track no longer exists.');
        try {
            for (i = 0; i < s.audioTracks.numTracks; i++) { mutes.push(s.audioTracks[i].isMuted()); if (args.track >= 0) s.audioTracks[i].setMute(i === args.track ? 0 : 1); }
            if (args.source === 'selection') { s.setInPoint(start); s.setOutPoint(end); }
            s.exportAsMediaDirect(output.fsName, preset.fsName, args.source === 'selection' || args.source === 'inout' ? 1 : 0);
            output = new File(args.path);
            if (!output.exists || output.length <= 44) throw Error('Premiere did not produce a usable WAV. Check the preset.');
        } finally {
            for (i = 0; i < mutes.length; i++) s.audioTracks[i].setMute(mutes[i] ? 1 : 0);
            if (args.source === 'selection') { s.setInPoint(inPoint); s.setOutPoint(outPoint); }
        }
        return { path: output.fsName, offset: start, duration: end - start, sequenceId: String(s.sequenceID) };
    }
    function findItem(folder, path) {
        for (var i = 0; i < folder.children.numItems; i++) { var item = folder.children[i]; try { if (item.getMediaPath && new File(item.getMediaPath()).fsName === path) return item; } catch (_) {} if (item.children && item.children.numItems) { var found = findItem(item, path); if (found) return found; } } return null;
    }
    function importItem(path) { var f = file(path); if (!app.project.importFiles([f.fsName], true, app.project.rootItem, false)) throw Error('Premiere rejected the file import.'); var item = findItem(app.project.rootItem, f.fsName); if (!item) throw Error('Imported media could not be located by its full path.'); return item; }
    function captions(args) {
        var s = seq(args), f = file(args.path, '.srt'), item = importItem(f.fsName);
        if (!s.createCaptionTrack) throw Error('This host does not expose caption creation. Save SRT and import it manually.');
        // Default format is Subtitle. Broadcast 608 is unsuitable for Sinhala.
        if (!s.createCaptionTrack(item, 0)) throw Error('Caption track creation failed. The SRT is saved; import it manually as Subtitle.');
        return { path: f.fsName };
    }
    function emptyTrack(tracks, index) { number(index, 0); if (index % 1 || index >= tracks.numTracks) throw Error('Select an existing track.'); var t = tracks[index]; if (t.clips.numItems) throw Error('Choose an empty target track to protect existing timeline clips.'); return t; }
    function addSpeech(args) { var s = seq(args), t = emptyTrack(s.audioTracks, args.track), item = importItem(args.path); t.overwriteClip(item, s.getPlayerPosition().seconds); if (!t.clips.numItems) throw Error('Premiere did not insert the speech clip.'); return { inserted: 1 }; }
    function motionKeys(clip, motion, frameTicks, length) {
        var values = { fade: [0, 100], pop: [76, 108, 100], bounce: [70, 108, 94, 104, 100] }[motion];
        var span = Math.min(Math.max(1, Math.round(.32 * TICKS / frameTicks)), Math.round(length * TICKS / frameTicks) - 1);
        // A single-frame caption must be fully visible.
        if (span < 1) return;
        var match = motion === 'fade' ? 'AE.ADBE Opacity' : 'AE.ADBE Motion', component, i, param;
        for (i = 0; i < clip.components.numItems; i++) {
            component = clip.components[i];
            if (component.matchName === match) { param = component.properties[motion === 'fade' ? 0 : 1]; break; }
        }
        if (!param || !param.areKeyframesSupported()) throw Error('Motion controls unavailable.');
        param.setTimeVarying(true);
        var count = Math.min(span + 1, values.length), expected = [], origin = Number(clip.inPoint.ticks);
        if (!isFinite(origin)) origin = Math.round(clip.inPoint.seconds * TICKS);
        for (i = 0; i < count; i++) {
            var at = new Time(), value = values[Math.round(i * (values.length - 1) / (count - 1))];
            at.ticks = String(origin + Math.round(span * i / (count - 1)) * frameTicks);
            param.addKey(at);
            param.setValueAtKey(at, value, i === count - 1 ? 1 : 0);
            expected.push({ time: at, value: value });
        }
        // Check actual keys after all writes. A setter return code alone cannot verify animation.
        var keys = param.getKeys(), j, found, saved;
        for (i = 0; i < expected.length; i++) {
            found = false;
            for (j = 0; keys && j < keys.length; j++) {
                if (String(keys[j].ticks) === String(expected[i].time.ticks)) { found = true; break; }
            }
            if (!found) throw Error('Missing motion keyframe.');
            saved = param.getValueAtKey(expected[i].time);
            if (typeof saved !== 'number' || !isFinite(saved) || Math.abs(saved - expected[i].value) > .01) throw Error('Incorrect motion keyframe value.');
        }
    }
    function graphics(args) {
        var s = seq(args), track = emptyTrack(s.videoTracks, args.track), rows = args.segments, frame = Number(s.timebase) / TICKS, i, r;
        if (!rows || !rows.length || rows.length > 2000 || !/^(pop|bounce|fade|reveal|highlight|timed)$/.test(args.motion)) throw Error('Invalid animation batch.');
        if (track.isLocked && track.isLocked()) throw Error('Unlock the selected video track.');
        if (args.motion === 'timed' && (!isFinite(args.fps) || Math.abs(args.fps - 1 / frame) > 0.00001)) throw Error('Sequence frame rate changed. Refresh and try again.');
        var paths = [], items = {}, bin, inserted = [], prev = 0, keyFailure = false;
        for (i = 0; i < rows.length; i++) {
            r = rows[i];
            r.start = Math.round(number(r.start, 0) / frame) * frame;
            r.end = Math.round(number(r.end, 0) / frame) * frame;
            if (r.start < prev || r.end <= r.start) throw Error('Graphic ' + (i + 1) + ' overlaps or is shorter than a frame. Review word timing.');
            prev = r.end;
            paths.push(file(r.path, '.png').fsName);
        }
        if (args.width && (args.width !== Number(s.frameSizeHorizontal) || args.height !== Number(s.frameSizeVertical))) throw Error('Sequence dimensions changed. Refresh and try again.');
        bin = app.project.rootItem.createBin('Chimera Captions ' + new Date().getTime());
        if (!bin || !app.project.importFiles(paths, true, bin, false)) throw Error('Graphic import failed. Check the Chimera Captions bin.');
        for (i = 0; i < bin.children.numItems; i++) {
            var item = bin.children[i]; items[new File(item.getMediaPath()).fsName] = item;
        }
        try {
            for (i = 0; i < rows.length; i++) {
                r = rows[i]; item = items[paths[i]];
                if (!item) throw Error('Missing imported graphic ' + (i + 1));
                track.overwriteClip(item, String(Math.round(r.start * TICKS)));
                if (track.clips.numItems !== i + 1) throw Error('Premiere did not insert graphic ' + (i + 1));
                var clip = track.clips[i];
                if (clip.projectItem.nodeId !== item.nodeId) throw Error('Unexpected clip on the target track.');
                inserted.push(clip);
                var end = new Time(); end.seconds = r.end; clip.end = end;
                if (Math.abs(clip.start.seconds - r.start) > frame / 2 || Math.abs(clip.end.seconds - r.end) > frame / 2) throw Error('Graphic timing mismatch at ' + (i + 1));
                if (/^(pop|bounce|fade)$/.test(args.motion)) {
                    try { motionKeys(clip, args.motion, Number(s.timebase), r.end - r.start); }
                    catch (keyError) { keyFailure = true; throw keyError; }
                }
            }
        } catch (error) {
            for (i = inserted.length - 1; i >= 0; i--) try { inserted[i].remove(false, true); } catch (_) {}
            var left = track.clips.numItems;
            if (left !== 0) throw Error('Rollback incomplete. V' + (args.track + 1) + ' still has ' + left + ' clip(s). Inspect the track and imported bin before retrying.');
            if (keyFailure) {
                // Only release this call's freshly created bin if every item belongs to this batch.
                var clean = false, owned = bin.children.numItems === paths.length;
                for (i = 0; owned && i < paths.length; i++) if (!items[paths[i]]) owned = false;
                if (owned && bin.deleteBin) try { clean = bin.deleteBin() === 0; } catch (_) {}
                return { inserted: 0, retryTimed: true, binRemoved: clean };
            }
            throw Error(error.message + ' V' + (args.track + 1) + ' is empty again. Inspect the imported bin.');
        }
        return { inserted: inserted.length };
    }
    function animate(args) {
        if (args.motion) return graphics(args);
        var s = seq(args), track = emptyTrack(s.videoTracks, args.track), template = file(args.template, '.mogrt'), rows = args.segments, added = [], i;
        if (!rows || !rows.length || rows.length > 2000) throw Error('Choose 1–2,000 animation clips per operation.');
        // A silent template still receives an audio offset. Require an empty audio track too.
        emptyTrack(s.audioTracks, args.audioTrack);
        for (i = 0; i < rows.length; i++) { number(rows[i].start, 0); number(rows[i].end, 0); if (rows[i].end <= rows[i].start || (i && rows[i].start < rows[i - 1].end) || typeof rows[i].text !== 'string' || rows[i].text.length > 10000) throw Error('Invalid animation cue.'); }
        try {
            for (i = 0; i < rows.length; i++) {
                var r = rows[i], clip = s.importMGT(template.fsName, String(Math.round(r.start * TICKS)), args.track, args.audioTrack);
                if (!clip) throw Error('Template import failed at cue ' + (i + 1)); added.push(clip);
                if (s.audioTracks[args.audioTrack].clips.numItems) throw Error('This template contains audio. Choose a silent MOGRT.');
                var component = clip.getMGTComponent(), param = null;
                if (component) for (var j = 0; j < component.properties.numItems; j++) if (component.properties[j].displayName === args.parameter) { param = component.properties[j]; break; }
                if (!param) throw Error('Template must expose a text control named "' + args.parameter + '".');
                var current = param.getValue(), next = r.text;
                if (typeof current === 'string' && /^\s*\{/.test(current)) {
                    var obj = parse(current);
                    if (!obj.hasOwnProperty('textEditValue')) throw Error('Unsupported template text control.');
                    // Do not guess how replacement text maps to multiple formatting runs.
                    if (obj.capPropTextRunCount > 1 || (obj.fontTextRunLength instanceof Array && obj.fontTextRunLength.length > 1)) throw Error('Multiple text formatting runs are not supported. Choose a single-style text template.');
                    obj.textEditValue = r.text;
                    // AE text parameters store UTF-16 run lengths alongside the text.
                    obj.fontTextRunLength = [r.text.length];
                    if (obj.hasOwnProperty('capPropTextRunCount')) obj.capPropTextRunCount = 1;
                    next = stringify(obj);
                }
                if (param.setValue(next, true) !== 0) throw Error('Could not change template text.');
                var end = new Time(); end.seconds = r.end; clip.end = end;
                if (Math.abs(clip.end.seconds - r.end) > Number(s.timebase) / TICKS + 0.001) throw Error('Template cannot fit the requested duration.');
            }
        } catch (error) {
            var failed = 0; for (i = added.length - 1; i >= 0; i--) try { added[i].remove(false, true); } catch (_) { failed++; }
            var audioClips = s.audioTracks[args.audioTrack].clips;
            for (i = audioClips.numItems - 1; i >= 0; i--) try { audioClips[i].remove(false, true); } catch (_) { failed++; }
            throw Error(error.message + (failed ? ' Some inserted clips could not be removed; inspect the target tracks.' : ' Inserted video clips were rolled back.'));
        }
        return { inserted: added.length };
    }
    function pick(args) { var chosen = args.save ? File.saveDialog(args.title || 'Save file') : File.openDialog(args.title || 'Choose file'); return chosen ? { path: chosen.fsName } : { cancelled: true }; }
    var methods = { info: info, exportAudio: exportAudio, captions: captions, speech: addSpeech, animate: animate, pick: pick };
    return { dispatch: function (method, encoded) { try { if (!methods.hasOwnProperty(method)) throw Error('Unknown host operation.'); if (typeof encoded !== 'string' || encoded.length > 4000000) throw Error('Host request is too large. Use a smaller batch.'); var args = parse(decodeURIComponent(encoded)); return stringify({ ok: true, data: methods[method](args) }); } catch (e) { return stringify({ ok: false, error: e.message || String(e) }); } } };
})();
