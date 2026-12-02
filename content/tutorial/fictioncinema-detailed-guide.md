# FictionCinema Detailed Guide

FictionCinema presents stories authored in Creative Studio as a visual reading experience. This guide follows the workflow from preparing a story to reading it.

## 1. Understand FictionCinema

**Purpose:** FictionCinema is the reader for stories you publish from Creative Studio.

**Find it:** Choose **FictionCinema** from the experience navigation.

**Steps:**
1. Browse the story cards in the library.
2. Choose a story to start reading, continue from its saved position, or read again if it is complete.

**Result:** The library opens stories published in this browser. Publishing adds a story to this library; it does not upload it online.

## 2. Show a character portrait beside prose dialogue

**Purpose:** Turn a character-attributed line in your chapter text into a speaker name, dialogue box, and profile portrait.

**Find it:** Edit the character in **Characters**, then open the story in **Project Overview → Writing → Stories**.

**Steps:**
1. In the character editor, open **Appearance & Additional Information → Appearance & portraits**. Add an image in **Profile picture** by uploading a file with the ↑ button or pasting an image link, then save the character.
2. In the story editor, expand **Story details** and select that character under **Characters in this story**.
3. In the story text, put the character's exact name at the start of a line, followed immediately by a colon and a space. For example:

   ```text
   Ava Quill: Hey!
   ```

4. For another speaker, start a new line with their linked character name in the same format. Save the story and preview it.

**Important:** Do not put `@` before the speaker name. `@` is for mentioning a character in the writing editor; it does not mark the speaker. For example, `@Ava Quill Hey:` will not match the character. Use `Ava Quill: Hey!`.

**Result:** FictionCinema displays the speaker's name and dialogue with the profile picture. If no profile picture is available, it uses the character's cover image, then a letter initial.

## 3. Stage a character in scene dialogue

**Purpose:** Put a character on stage beside structured scene dialogue, with control over their position and portrait.

**Find it:** Open the story editor and choose the **Scene Studio** button in the **Chapter Workspace**. This is separate from the **Writing / Planning** workspace view.

**Steps:**
1. Select the chapter, choose **＋ Add Scene**, then add a **＋ Dialogue** block to its timeline.
2. Select the Dialogue block. In **Block Properties**, choose a **Character** and enter the **Dialogue text**.
3. Set **Character position** to Left, Center, or Right. Under **Portrait / expression image**, keep the default portrait or select another image from the character profile.
4. Arrange the Dialogue block in the timeline. Add **Character Presentation** blocks when you want to show, hide, or reposition a character separately from a line of dialogue.
5. Check the result in **Live Scene Preview**.

**Result:** The character appears on stage while their dialogue is shown. This is different from prose dialogue: a Scene Studio dialogue block stages the character portrait on the scene, while a `Name: line` in chapter text displays the smaller speaker portrait beside the dialogue box.

## 4. Add a FictionCinema background

**Purpose:** Show a place image behind a chapter or choose a different background for an individual scene.

**Find it:** Add the image in **Worldbuilding → Places**. Then assign it from the chapter's **Location** field or from **Scene Studio**.

**Steps:**
1. Create or edit the place in **Worldbuilding → Places**. Open **Advanced details**, add an image in **Image** by uploading a file or pasting an image link, then save the place.
2. For a chapter-wide location, edit the story, select a chapter in the **Chapter Workspace** picker, then choose the place from **Location** in that chapter's details.
3. To set a scene-specific background, choose the **Scene Studio** button in the **Chapter Workspace**, select or add a scene, and choose the place in **Scene setup → Location**.
4. In **Scene setup → Background image**, leave **Use selected location image** to use that place's image. To use another existing image instead, select it from the list; it can come from a place, character profile, or story cover.
5. Use **Live Scene Preview** or **Open Reader Preview** to check the image.

**Result:** FictionCinema shows the place image as the chapter or scene background. The location name and description can appear even when the place has no image, so add an image separately if you want artwork behind the text.

## 5. Change the background during a scene

**Purpose:** Change the setting at the right point in a scene.

**Find it:** In **Scene Studio**, add or select a **Visual Change** block in the scene timeline.

**Steps:**
1. Select the block and open **Block Properties → Visual changes**.
2. Under **Location change** and **Background change**, keep the current choice, clear it, or select an existing location or image.
3. Move the block to the point where the change should happen, then check **Live Scene Preview**.

**Result:** The reader fades between changed backgrounds as it advances through the scene. The fade is part of the visual change; readers do not need to take an extra step for it.

## 6. Preview and review a story

**Purpose:** Check the authored scene or story before reading it from the library.

**Find it:** In **Scene Studio**, use **Live Scene Preview** or **Open Reader Preview**. In the story editor, use **Preview** to review the broader story.

**Steps:**
1. Watch **Live Scene Preview** as you edit a scene.
2. Choose **Open Reader Preview** to check the selected scene in the reader.
3. Use the story's **Preview** control to review its chapters and reading flow.
4. While reading, use Previous/Next and the chapter selector to revisit content. **Dialogue History** shows narration and dialogue from the current reading session.

**Result:** You can review scene staging and story flow before publishing or while editing. Scene preview does not change the story's saved reading position.

## 7. Use reader settings and reading progress

**Purpose:** Adjust the reading presentation and return to your place later.

**Find it:** Open a story from the FictionCinema library, then open the reader menu and choose **Reader Settings**.

**Steps:**
1. Choose **Small**, **Normal**, or **Large** text for dialogue and narration.
2. Choose the dialogue-box opacity that is easiest to read.
3. Turn on **Auto-Advance** if desired and select its 3-, 5-, or 8-second minimum. Longer entries receive more reading time. Auto-Advance pauses while a reader menu is open and stops at the last entry of a chapter so you can choose when to continue.
4. Choose **Reset to defaults** to restore the default settings.
5. Navigate with Previous/Next or the chapter selector. Your reading position is saved on this device.

**Result:** Text and opacity changes take effect immediately. Text and delay preferences are saved on this device; Auto-Advance itself applies to the current reading session. When you return to an unfinished story, choose **Continue Reading** to resume.

## 8. Export a standalone Web Edition

**Purpose:** Share a published story as a self-contained reader package.

**Find it:** In the FictionCinema library, choose **Export Web Edition** on a published story.

**Steps:**
1. Export the story and save the ZIP archive.
2. Extract the archive and open `index.html` in a browser, or upload the extracted package to a static host.
3. Check `manifest.json` for story metadata, included assets, and warnings. If an external image cannot be retrieved with CORS, its original link is retained rather than replaced; it may need an internet connection and may not display offline. If the selected Google Font cannot be packaged, the edition uses its FictionCinema default font.

**Result:** The edition preserves the story's chapter and scene order, reader presentation settings, and referenced media. Its HTML, CSS, JavaScript, fonts, and assets are packaged independently of the FictionTale application. Exporting does not modify the source project; the edition is a reader copy, not an editable project backup.
