The three WOFF2 files are text subsets of Iosevka Term Nerd Font Mono 34.8.0
from [Nerd Fonts v3.5.1](https://github.com/ryanoasis/nerd-fonts/releases/download/v3.5.1/IosevkaTerm.zip).
Copyright 2015–2026 Renzhi Li. See `iosevka-OFL.txt`.

Run this from the extracted archive with FontTools and Brotli installed:

```sh
for pair in Regular:400 Medium:500 SemiBold:600; do
  pyftsubset "IosevkaTermNerdFontMono-${pair%:*}.ttf" \
    --unicodes='U+0000-024F,U+0300-036F,U+0370-052F,U+1E00-1EFF,U+2000-206F,U+20A0-20CF,U+2100-22FF,U+2500-25FF,U+FEFF,U+FFFD' \
    --layout-features='cv36,cv42,ccmp,mark,mkmk' --flavor=woff2 \
    --output-file="iosevka-term-${pair#*:}.woff2"
done
```
