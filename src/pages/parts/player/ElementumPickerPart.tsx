import { useNavigate } from "react-router-dom";

import { ElementumSourceView } from "@/components/player/elementum/ElementumSourceView";
import { Menu } from "@/components/player/internals/ContextMenu";

export function ElementumPickerPart() {
  const navigate = useNavigate();

  return (
    <div className="h-full w-full flex items-center justify-center px-3 py-4 sm:px-6">
      <div className="w-full max-w-xl h-[72vh] max-h-[680px] flex flex-col">
        <Menu.CardWithScrollable>
          <ElementumSourceView onBack={() => navigate(-1)} />
        </Menu.CardWithScrollable>
      </div>
    </div>
  );
}
