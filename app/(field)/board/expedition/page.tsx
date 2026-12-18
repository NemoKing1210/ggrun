import { getBoardViewer } from "@/components/board/get-board-screen";
import { cellGuideSettings } from "@/components/board/cell-guide";
import { ExpeditionPreview } from "@/components/board/field/ExpeditionPreview";
import { passRules } from "@/components/board/field/plan";
import { PageContainer } from "@/components/ui/PageContainer";
import { SeasonConfigSchema } from "@/lib/engine/config";
import { mulberry32 } from "@/lib/engine/iee/reel";
import { getT } from "@/lib/i18n/server";
import { generateBoardCells } from "@/lib/modules/catalog/pool/board-generator";
import { LONG_RUN_PRESET } from "@/lib/modules/season/long-run";

export async function generateMetadata() {
  const { t } = await getT();
  return { title: t.board.forks.title };
}

export default async function ExpeditionPage() {
  const config = SeasonConfigSchema.parse(LONG_RUN_PRESET);
  const cells = generateBoardCells(config, mulberry32(120)).map(({ position, cellType, config }) => ({ position, cellType, config }));
  return (
    <PageContainer className="board-page">
      <ExpeditionPreview character={{ viewer: await getBoardViewer() }} cells={cells} route={config.board.route} rules={passRules(config)} settings={cellGuideSettings(config)} />
    </PageContainer>
  );
}
