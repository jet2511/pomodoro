import replaceElement from 'lucide/dist/esm/replaceElement.mjs';
import Clock from 'lucide/dist/esm/icons/clock.mjs';
import PictureInPicture from 'lucide/dist/esm/icons/picture-in-picture.mjs';
import User from 'lucide/dist/esm/icons/user.mjs';
import Settings from 'lucide/dist/esm/icons/settings.mjs';
import SkipForward from 'lucide/dist/esm/icons/skip-forward.mjs';
import Hourglass from 'lucide/dist/esm/icons/hourglass.mjs';
import Plus from 'lucide/dist/esm/icons/plus.mjs';
import X from 'lucide/dist/esm/icons/x.mjs';
import Bot from 'lucide/dist/esm/icons/bot.mjs';
import Volume2 from 'lucide/dist/esm/icons/volume-2.mjs';
import Palette from 'lucide/dist/esm/icons/palette.mjs';
import CloudUpload from 'lucide/dist/esm/icons/cloud-upload.mjs';

const ICONS: Record<string, unknown> = {
    Clock,
    PictureInPicture,
    User,
    Settings,
    SkipForward,
    Hourglass,
    Plus,
    X,
    Bot,
    Volume2,
    Palette,
    CloudUpload,
};

export function refreshIcons(): void {
    const elementsToReplace = document.querySelectorAll('[data-lucide]');
    Array.from(elementsToReplace).forEach((element) => {
        replaceElement(element, {
            nameAttr: 'data-lucide',
            icons: ICONS,
            attrs: {},
        });
    });
}
