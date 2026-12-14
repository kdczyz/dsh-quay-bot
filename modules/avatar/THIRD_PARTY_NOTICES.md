# Third-party notices

## Open Bot Avatar

The WebGL2 fluffy renderer in the following paths is adapted from
[DominikScholz/open-bot-avatar](https://github.com/DominikScholz/open-bot-avatar):

- `src/core/distance.ts`
- `src/core/dom/eye.ts`
- `src/core/dom/materials/shape.ts`
- `src/core/dom/materials/socket.ts`
- `src/core/dom/fluffy/mesh.ts`
- `src/core/dom/fluffy/shaders.ts`
- `src/core/dom/fluffy/dye.ts`
- `src/core/dom/fluffy/renderer.ts`

The adaptations connect the renderer to Avatar Forge's frame model, preserve its
existing expressions and state machine, and retain the local 2D/SVG material as a
fallback when WebGL2 is unavailable.

### MIT License

Copyright (c) 2026 Dominik Scholz

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
