//! The blobs an asset's manifest names, on its row, so the manifest and the blobs it names are
//! compared whichever of them lands second.

use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub(crate) struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        // Null until a manifest is accepted. A row that already holds one when this runs names
        // the blobs it holds: the server compared nothing before, so what it holds is all it
        // knows, and an original still awaited is admitted as it was.
        for column in [Assets::NamedOriginal, Assets::NamedMetadata] {
            manager
                .alter_table(
                    Table::alter()
                        .table(Assets::Table)
                        .add_column_if_not_exists(ColumnDef::new(column).text().null())
                        .to_owned(),
                )
                .await?;
        }
        manager
            .get_connection()
            .execute_unprepared(
                "UPDATE assets a SET named_original = o.address, named_metadata = m.address \
                 FROM asset_blobs o, asset_blobs m \
                 WHERE a.chain_head IS NOT NULL \
                   AND o.asset_id = a.asset_id AND o.role = 'original' \
                   AND m.asset_id = a.asset_id AND m.role = 'metadata'",
            )
            .await?;
        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        for column in [Assets::NamedOriginal, Assets::NamedMetadata] {
            manager
                .alter_table(
                    Table::alter()
                        .table(Assets::Table)
                        .drop_column(column)
                        .to_owned(),
                )
                .await?;
        }
        Ok(())
    }
}

#[derive(DeriveIden)]
enum Assets {
    Table,
    NamedOriginal,
    NamedMetadata,
}
