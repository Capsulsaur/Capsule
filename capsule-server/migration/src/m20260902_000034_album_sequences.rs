//! The album sequence (#1498): the position an album page carries, beside the owner's, so a
//! member's page says nothing about what the owner publishes into other albums.

use sea_orm_migration::prelude::*;

#[derive(DeriveMigrationName)]
pub(crate) struct Migration;

#[async_trait::async_trait]
impl MigrationTrait for Migration {
    async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        // A counter row per album, as `owner_sequences` is per owner and for its reason: numbers
        // are allocated by the transaction that makes the row readable, so allocation order is
        // commit order.
        manager
            .create_table(
                Table::create()
                    .table(AlbumSequences::Table)
                    .if_not_exists()
                    .col(ColumnDef::new(AlbumSequences::OwnerId).text().not_null())
                    .col(ColumnDef::new(AlbumSequences::AlbumId).text().not_null())
                    .col(
                        ColumnDef::new(AlbumSequences::NextSeq)
                            .big_integer()
                            .not_null(),
                    )
                    .primary_key(
                        Index::create()
                            .col(AlbumSequences::OwnerId)
                            .col(AlbumSequences::AlbumId),
                    )
                    .to_owned(),
            )
            .await?;
        for column in [Assets::AlbumSeq, Assets::AlbumFirstSeq] {
            manager
                .alter_table(
                    Table::alter()
                        .table(Assets::Table)
                        .add_column_if_not_exists(ColumnDef::new(column).big_integer().null())
                        .to_owned(),
                )
                .await?;
        }
        // Zero is no position: a manifest applied before this ran has none to report.
        manager
            .alter_table(
                Table::alter()
                    .table(AppliedManifests::Table)
                    .add_column_if_not_exists(
                        ColumnDef::new(AppliedManifests::AlbumSeq)
                            .big_integer()
                            .not_null()
                            .default(0),
                    )
                    .to_owned(),
            )
            .await?;
        // An album's page: one owner's album, above a position, in order.
        manager
            .create_index(
                Index::create()
                    .if_not_exists()
                    .name("idx_assets_owner_album_seq")
                    .table(Assets::Table)
                    .col(Assets::OwnerId)
                    .col(Assets::AlbumId)
                    .col(Assets::AlbumSeq)
                    .to_owned(),
            )
            .await?;
        // Rows already published are numbered within their album in the order they hold in their
        // owner's sequence, and every owner moves epoch: a cursor minted over the owner's numbers
        // is refused rather than resumed against the album's.
        manager
            .get_connection()
            .execute_unprepared(
                "UPDATE assets a SET album_seq = n.seq, album_first_seq = n.seq \
                 FROM (SELECT asset_id, row_number() OVER \
                         (PARTITION BY owner_id, album_id ORDER BY sync_seq) AS seq \
                       FROM assets WHERE sync_seq IS NOT NULL) n \
                 WHERE n.asset_id = a.asset_id; \
                 INSERT INTO album_sequences (owner_id, album_id, next_seq) \
                 SELECT owner_id, album_id, MAX(album_seq) FROM assets \
                 WHERE album_seq IS NOT NULL GROUP BY owner_id, album_id; \
                 UPDATE applied_manifests m SET album_seq = a.album_seq \
                 FROM assets a WHERE a.chain_head = m.manifest_hash AND a.album_seq IS NOT NULL; \
                 INSERT INTO owner_sync_epochs (owner_id, epoch) \
                 SELECT owner_id, 1 FROM owner_sequences WHERE true \
                 ON CONFLICT (owner_id) DO UPDATE SET epoch = owner_sync_epochs.epoch + 1",
            )
            .await?;
        Ok(())
    }

    async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
        manager
            .drop_index(
                Index::drop()
                    .if_exists()
                    .name("idx_assets_owner_album_seq")
                    .table(Assets::Table)
                    .to_owned(),
            )
            .await?;
        for column in [Assets::AlbumSeq, Assets::AlbumFirstSeq] {
            manager
                .alter_table(
                    Table::alter()
                        .table(Assets::Table)
                        .drop_column(column)
                        .to_owned(),
                )
                .await?;
        }
        manager
            .alter_table(
                Table::alter()
                    .table(AppliedManifests::Table)
                    .drop_column(AppliedManifests::AlbumSeq)
                    .to_owned(),
            )
            .await?;
        manager
            .drop_table(Table::drop().table(AlbumSequences::Table).to_owned())
            .await?;
        Ok(())
    }
}

#[derive(DeriveIden)]
enum AlbumSequences {
    Table,
    OwnerId,
    AlbumId,
    NextSeq,
}

#[derive(DeriveIden)]
enum Assets {
    Table,
    OwnerId,
    AlbumId,
    AlbumSeq,
    AlbumFirstSeq,
}

#[derive(DeriveIden)]
enum AppliedManifests {
    Table,
    AlbumSeq,
}
