# Asset Editor

> Place, style and save the text on a campaign creative

## What it is

The Asset Editor (#/asset-edit) opens one campaign asset, from the Edit button on an asset in Campaign Studio or on a campaign page, or from the Asset Editor card in Brand Studio (which opens your brand's most recent asset). It shows a canvas in the asset's platform shape (for example 1:1 for Instagram Feed, 16:9 for Web Banner) with the picture filling it and the Headline, Body and CTA laid on top on a 3 x 3 grid. Pick a block with the Headline / Body / CTA tabs or by clicking it on the canvas, then change its Text, Position, Size, Align, Color, Background and Font in the right-hand panel. The top bar has Swap image and Clean background (AI makes a new picture), Upload image, Animate →, a status message and Save. Your brand's colors and fonts are offered as choices. Changes are kept only when you click Save ('Asset saved').

**Best for:** Anyone finishing a Campaign Studio creative who wants the copy placed and styled on the picture.

## When to use it

- The text on a campaign asset needs to move, resize or change color.
- You want to reword the headline, body or CTA of an asset.
- You want a different picture behind the text: a new AI picture, a text-free background or your own upload.
- You want to send the finished picture to Animate Studio.

## Key features

- Canvas in the asset's platform shape with live text over the picture.
- Headline / Body / CTA tabs; click a block on the canvas to select it.
- Text, Position (3 x 3 grid), Size, Align, Color, Background and Font controls per block.
- Brand colors as swatches and brand fonts in the Font list.
- Swap image and Clean background (AI), Upload image.
- Animate → to Animate Studio.
- Save with status messages.

## Modes

- **Swap image**: A new picture from the asset's campaign concept with the current headline drawn into it. Use it for: When you want the headline baked into the picture.
- **Clean background**: A new picture from the concept with no text, leaving space for the overlaid copy. Use it for: When you place the text with the editor's controls.

## Every feature, one by one

### Canvas

The main area shows the asset in its platform's shape (Instagram Feed, LinkedIn and Facebook Ad 1:1; Instagram Story 9:16; X / Twitter, Web Banner, Email Header and YouTube Thumbnail 16:9) with the picture filling it. The headline, body and CTA are drawn on top; Click a text block to select it; the selected block has a dashed outline. New campaign assets start with all three blocks at the bottom left, the headline huge and white, the body small and white, and the CTA medium black text with a white background.

**Why use it:** See exactly how the creative will look while you edit.

**You need:** An asset opened from a campaign.

**Watch out:** Tall formats are limited to 75% of the window height. A block with empty text is not shown on the canvas.

### Headline, Body and CTA tabs

Three tabs above the controls choose which text block the panel edits. Clicking a block on the canvas does the same.

**Why use it:** Style each block separately.

**You need:** None.

**Watch out:** One block is edited at a time.

### Text

A text box with the selected block's words. The canvas updates as you type.

**Why use it:** Reword AI copy or fix typos.

**You need:** None.

**Watch out:** No word limit is applied here (Campaign Studio's platform word limits only apply when the copy is generated).

### Position

Nine buttons (top left, top center, top right, middle left, middle center, middle right, bottom left, bottom center, bottom right) place the selected block in that part of the canvas. Blocks sharing a position stack in order Headline, Body, CTA.

**Why use it:** Put the text where the picture has empty space.

**You need:** None.

**Watch out:** Only these nine spots; there is no free dragging.

### Size

Four sizes: small, medium, large and huge. Sizes scale with the canvas width.

**Why use it:** Set the visual hierarchy between headline, body and CTA.

**You need:** None.

**Watch out:** No exact point size can be typed.

### Align

left, center or right text alignment for the selected block.

**Why use it:** Match the alignment to the block's position.

**You need:** None.

**Watch out:** None in the code.

### Color

Text color for the selected block: swatches for white, black and your brand's primary and secondary colors, a color picker, and a box where you can type a hex code (placeholder '#3366ff').

**Why use it:** Keep text readable and on-brand.

**You need:** None.

**Watch out:** Only brand colors saved as six-digit hex codes (like #c9a24a) appear as swatches.

### Background

A color behind the selected block's text. The first swatch (crossed out) means none; then white, black and your brand colors, plus a color picker and a hex box (placeholder '(none)'). The canvas shows the color as a box behind the text (rounded for body and headline, a pill shape for the CTA).

**Why use it:** Make text stand out on a busy picture or give the CTA a colored button shape.

**You need:** None.

**Watch out:** This colors the text block, not the whole canvas. Choose none to remove it.

### Font

A dropdown with your brand's Detected Fonts (marked '(brand)') followed by System Sans, System Serif, System Mono, Inter, Helvetica and Georgia. Each option is shown in its own font.

**Why use it:** Use your brand typeface or a clean fallback.

**You need:** None.

**Watch out:** A brand font only displays correctly if your browser has it.

### Swap image and Clean background

Two top-bar buttons that ask the AI for a new picture for this asset from its campaign concept. Swap image ('Generate a new image for this asset') makes a picture with the current headline drawn into it; Clean background ('Generate a clean background with no baked-in text') makes one with no text. While working the button reads 'Regenerating…' and other picture buttons are disabled. Then the status says 'New image ready — save to keep it'.

**Why use it:** Try another visual without leaving the editor.

**You need:** An asset that came from a Campaign Studio concept, and a connected API key.

**Watch out:** Shows 'This asset has no campaign concept to regenerate from' if the asset has no concept or platform. The new picture is lost unless you click Save.

### Upload image

Pick an image file from your computer to use as the picture. The button reads 'Uploading…' while it works; then the status says 'Image uploaded — save to keep it'. If hosting the file fails, the editor keeps a local copy and says 'Upload failed (...); using a local copy'.

**Why use it:** Use your own photo behind the copy.

**You need:** An image file.

**Watch out:** Images only. A local copy is stored inside the browser's brand data, so very large files may not save. Click Save to keep it.

### Animate

The 'Animate →' button sends the current picture to Animate Studio.

**Why use it:** Turn the creative's picture into a short video.

**You need:** An asset with a picture.

**Watch out:** Only shown when the asset has a picture. It sends the picture only, not the text you placed on it.

### Save

Save stores the headline, body and CTA text, the picture and the full layout (positions, sizes, colors, fonts) with the asset. It shows the toast 'Asset saved' and the status 'Saved'. Before that the status reads 'Edit, then save.' or 'Unsaved changes'.

**Why use it:** Keep your edits; the campaign page and Campaign Studio cards then show the new text.

**You need:** None.

**Watch out:** There is no undo, auto-save or download/export button.

### Back to campaign

'← Back to campaign' opens the campaign page this asset belongs to (or the Brand DNA page if the asset has no campaign).

**Why use it:** Return to the other assets of the campaign.

**You need:** None.

**Watch out:** Unsaved changes are lost; click Save first.

## How to use it

1. Click Edit on a campaign asset.
2. Choose Headline, Body or CTA.
3. Edit Text, Position, Size, Align, Color, Background and Font.
4. Optionally change the picture.
5. Click Save.

## Inputs

- **Position** (optional): One of nine spots on a 3 x 3 grid.
- **Size** (optional): small, medium, large or huge.
- **Uploaded image** (optional): Your own picture behind the text.

## What you get

- The updated asset (text, picture and layout) saved in your browser

## Example workflows

### Fix a banner

1. Click Edit on a Web Banner asset.
2. Headline: Position top left, Size huge.
3. CTA: Color set to a brand color.
4. Click Save.

### Own photo with brand copy

1. Click Upload image and pick your photo.
2. Adjust text color for contrast.
3. Click Save, then Animate →.

## Use cases

### Brand-consistent social post

Polish an AI creative with brand fonts and colors.

1. Pick brand font and colors.
2. Place text.
3. Save.

**Result:** A saved asset with styled copy over its picture.

## Limits to know about

- **No export**: You cannot download the finished creative with its text from here. Workaround: Take a screenshot of the canvas, or use the picture via Animate.
- **Needs an asset**: Opening #/asset-edit directly, without an asset, shows 'Asset not found'. Workaround: Click Edit on an asset in Campaign Studio or on a campaign page, or use the Asset Editor card in Brand Studio.

## Troubleshooting

- **Headline may appear twice** Why: Swap image draws the headline into the picture while the editor also overlays it. Fix: Use Clean background instead, or clear the overlaid headline text.
- **Brand font looks like a default font** Why: The font is not available in your browser. Fix: Choose a system font from the Font list.

## FAQ

**How do I open the Asset Editor?**

Click Edit on an asset in Campaign Studio or on a campaign page. The Asset Editor card in Brand Studio opens your brand's most recent asset; if the brand has none it opens Campaign Studio ('Create a campaign first to edit its assets'), and with no brand it shows 'Analyze a brand first, then create a campaign to edit its assets'.

**Can I download the result?**

No, the editor has no download or export button.

**Can I drag the text?**

No. Use the nine Position buttons.

**Where do the color swatches come from?**

White and black plus your brand's Primary and Secondary colors from the Brand DNA page.

**Do Swap image and Clean background use AI?**

Yes. They make a new picture from the asset's campaign concept; Clean background leaves out text.

## Tips

- Use Clean background when you place text with the editor.
- Pick a text Color that contrasts with the picture.
- Save often; there is no undo.
- Keep the headline short for small formats.
- Check contrast between text and picture.

## Related studios

- **Campaign Studio**: Creates the assets Move there when: You need new assets or platforms.
- **Brand DNA Editor**: Supplies colors and fonts Move there when: The swatches or fonts are wrong.
- **Brand Studio**: Paste any website URL - get your Brand DNA, on-brand campaigns, product photos and videos
- **Animate Studio**: Motion Move there when: You want a video of the picture.
- **Edit Studio**: 16 AI photo tools plus 72 one-click apps: remove objects and backgrounds, reframe, ad shots, video effects and more.
