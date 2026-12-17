/* Run in After Effects: File > Scripts > Run Script File. No external assets required. */
(function () {
    if (!app.project) app.newProject();
    var destination = Folder.selectDialog('Choose a folder for Chimera MOGRT templates');
    if (!destination) return;
    app.beginUndoGroup('Build Chimera caption templates');
    var names = ['Fade', 'Pop', 'Bounce', 'Word Reveal'], errors = [], built = [];
    try {
        for (var i = 0; i < names.length; i++) {
            var name = 'Chimera ' + names[i];
            var comp = app.project.items.addComp(name, 1920, 1080, 1, 30, 30);
            comp.motionGraphicsTemplateName = name;
            var text = comp.layers.addText('ඔබේ කතාවට වචන දෙන්න.');
            text.name = 'Caption'; text.outPoint = 30;
            var source = text.property('ADBE Text Properties').property('ADBE Text Document');
            var doc = source.value;
            doc.font = 'NotoSansSinhala-Regular'; doc.fontSize = 74; doc.fillColor = [1, 1, 1]; doc.applyFill = true; doc.applyStroke = true; doc.strokeColor = [0.03, 0.06, 0.04]; doc.strokeWidth = 6; doc.strokeOverFill = false; doc.justification = ParagraphJustification.CENTER_JUSTIFY;
            source.setValue(doc);
            var transform = text.property('ADBE Transform Group');
            transform.property('ADBE Position').setValue([960, 890]);
            transform.property('ADBE Anchor Point').expression = 'var r=sourceRectAtTime(0,false); [r.left+r.width/2,r.top+r.height/2]';
            if (!source.addToMotionGraphicsTemplateAs(comp, 'Caption')) throw Error('Could not expose Caption control.');
            transform.property('ADBE Position').addToMotionGraphicsTemplateAs(comp, 'Position');
            transform.property('ADBE Scale').addToMotionGraphicsTemplateAs(comp, 'Scale');
            if (names[i] === 'Fade') transform.property('ADBE Opacity').expression = 'ease(time-inPoint,0,0.18,0,100)';
            if (names[i] === 'Pop') transform.property('ADBE Scale').expression = 'var t=time-inPoint; var s=t<0.16?ease(t,0,0.16,65,108):ease(t,0.16,0.26,108,100); value*s/100';
            if (names[i] === 'Bounce') transform.property('ADBE Position').expression = 'var t=time-inPoint; value+[0,-Math.abs(Math.sin(t*16))*90*Math.exp(-t*8)]';
            if (names[i] === 'Word Reveal') {
                // Animate opacity per word; never substring Sinhala combining characters.
                var animator = text.property('ADBE Text Properties').property('ADBE Text Animators').addProperty('ADBE Text Animator');
                animator.property('ADBE Text Animator Properties').addProperty('ADBE Text Opacity').setValue(0);
                var selector = animator.property('ADBE Text Selectors').addProperty('ADBE Text Selector');
                selector.property('ADBE Text Percent Start').expression = 'Math.min(100,(time-inPoint)/0.8*100)';
                selector.property('ADBE Text Percent End').setValue(100);
                selector.property('ADBE Text Range Advanced').property('ADBE Text Range Type2').setValue(3);
            }
            comp.openInEssentialGraphics(); built.push(comp);
        }
        // AE requires a saved project to export. Its native dialog handles save/overwrite.
        app.project.saveWithDialog();
        if (!app.project.file) throw Error('Save the project before exporting MOGRTs.');
        for (var j = 0; j < built.length; j++) {
            if (!built[j].exportAsMotionGraphicsTemplate(false, destination.fsName)) errors.push(built[j].name + ' could not export (a file may already exist).');
        }
    } catch (e) { errors.push(e.message || String(e)); }
    finally { app.endUndoGroup(); }
    alert(errors.length ? errors.join('\n') : 'Four silent Chimera templates exported. Choose one in the Animate tab.');
})();
