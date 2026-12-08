"""Durable account invalidations and cross-worker resource notifications.

Revision ID: 0018_account_realtime
Revises: 0017_handoff_features
"""

from alembic import op
import sqlalchemy as sa


revision = "0018_account_realtime"
down_revision = "0017_handoff_features"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "playlist_deletions",
        sa.Column("authorized_account_ids", sa.JSON(), server_default=sa.text("'[]'"), nullable=False),
    )
    op.create_table(
        "account_stream_cursors",
        sa.Column("account_id", sa.Uuid(), primary_key=True),
        sa.Column("cursor", sa.BigInteger(), nullable=False, server_default="0"),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.CheckConstraint("cursor >= 0", name="ck_account_stream_cursors_cursor"),
    )
    op.create_table(
        "account_stream_events",
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("cursor", sa.BigInteger(), nullable=False),
        sa.Column("stream", sa.String(length=24), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["account_id"], ["accounts.id"], ondelete="CASCADE"),
        sa.CheckConstraint("stream IN ('notifications', 'playlists', 'rooms')", name="ck_account_stream_events_stream"),
        sa.PrimaryKeyConstraint("account_id", "cursor"),
    )
    op.create_index("ix_account_stream_events_account_cursor", "account_stream_events", ["account_id", "cursor"])

    op.execute("""
    CREATE FUNCTION cuevo_publish_account_event(p_account uuid, p_stream text)
    RETURNS void LANGUAGE plpgsql AS $$
    DECLARE event_id bigint;
    BEGIN
      IF p_account IS NULL THEN RETURN; END IF;
      INSERT INTO account_stream_cursors(account_id, cursor)
      VALUES (p_account, 1)
      ON CONFLICT (account_id) DO UPDATE
        SET cursor = account_stream_cursors.cursor + 1
      RETURNING cursor INTO event_id;
      INSERT INTO account_stream_events(account_id, cursor, stream)
      VALUES (p_account, event_id, p_stream);
      PERFORM pg_notify('cuevo_account_events', json_build_object(
        'accountId', p_account, 'cursor', event_id, 'stream', p_stream
      )::text);
    END $$;

    CREATE FUNCTION cuevo_notification_stream_trigger()
    RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      PERFORM cuevo_publish_account_event(
        CASE WHEN TG_OP = 'DELETE' THEN OLD.recipient_account_id ELSE NEW.recipient_account_id END,
        'notifications'
      );
      RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END $$;
    CREATE TRIGGER trg_notifications_account_stream
      AFTER INSERT OR UPDATE OF read_at OR DELETE ON notifications
      FOR EACH ROW EXECUTE FUNCTION cuevo_notification_stream_trigger();

    CREATE FUNCTION cuevo_friendship_stream_trigger()
    RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE low_id uuid; high_id uuid;
    BEGIN
      low_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.account_low ELSE NEW.account_low END;
      high_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.account_high ELSE NEW.account_high END;
      PERFORM cuevo_publish_account_event(low_id, 'notifications');
      PERFORM cuevo_publish_account_event(high_id, 'notifications');
      RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END $$;
    CREATE TRIGGER trg_friendships_account_stream
      AFTER INSERT OR UPDATE OR DELETE ON friendships
      FOR EACH ROW EXECUTE FUNCTION cuevo_friendship_stream_trigger();

    CREATE FUNCTION cuevo_playlist_event_trigger()
    RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE v_playlist_id uuid; playlist_owner uuid; is_public boolean; event_revision integer;
      event_type text; op_id uuid; payload jsonb; target_id uuid;
    BEGIN
      v_playlist_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.playlist_id ELSE NEW.playlist_id END;
      event_revision := CASE WHEN TG_OP = 'DELETE' THEN OLD.revision ELSE NEW.revision END;
      event_type := CASE WHEN TG_OP = 'DELETE' THEN OLD.event_type ELSE NEW.event_type END;
      op_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.operation_id ELSE NEW.operation_id END;
      payload := CASE WHEN TG_OP = 'DELETE' THEN OLD.payload ELSE NEW.payload END;
      SELECT owner_account_id, visibility = 'public' INTO playlist_owner, is_public
      FROM playlists WHERE id = v_playlist_id;
      IF playlist_owner IS NOT NULL THEN
        FOR target_id IN
          SELECT account_id FROM (
            SELECT playlist_owner AS account_id
            UNION SELECT i.invitee_account_id FROM playlist_invitations i WHERE i.playlist_id=v_playlist_id
            UNION SELECT p.account_id FROM profiles p WHERE is_public
          ) recipients ORDER BY account_id
        LOOP
          PERFORM cuevo_publish_account_event(target_id, 'playlists');
        END LOOP;
      END IF;
      PERFORM pg_notify('cuevo_resource_events', json_build_object(
        'resourceType','playlist','resourceId',v_playlist_id,
        'eventId',CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END,
        'revision',event_revision,'eventType',event_type
      )::text);
      RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END $$;
    CREATE TRIGGER trg_playlist_events_notify
      AFTER INSERT ON playlist_events FOR EACH ROW EXECUTE FUNCTION cuevo_playlist_event_trigger();

    CREATE FUNCTION cuevo_playlist_deletion_trigger()
    RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE target_id uuid;
    BEGIN
      FOR target_id IN
        SELECT account_id FROM (
          SELECT NEW.owner_account_id AS account_id
          UNION SELECT i.invitee_account_id FROM playlist_invitations i WHERE i.playlist_id=NEW.playlist_id
          UNION SELECT p.account_id FROM profiles p WHERE EXISTS
            (SELECT 1 FROM playlists pl WHERE pl.id=NEW.playlist_id AND pl.visibility='public')
        ) recipients ORDER BY account_id
      LOOP
        PERFORM cuevo_publish_account_event(target_id, 'playlists');
      END LOOP;
      PERFORM pg_notify('cuevo_resource_events', json_build_object(
        'resourceType','playlist','resourceId',NEW.playlist_id,
        'eventId',NEW.id,
        'revision',NEW.result_revision,'eventType','playlist.deleted'
      )::text);
      RETURN NEW;
    END $$;
    CREATE TRIGGER trg_playlist_deletions_notify AFTER INSERT ON playlist_deletions
      FOR EACH ROW EXECUTE FUNCTION cuevo_playlist_deletion_trigger();

    CREATE FUNCTION cuevo_playlist_invitation_trigger()
    RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE v_playlist_id uuid; invitee uuid; target_id uuid;
    BEGIN
      v_playlist_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.playlist_id ELSE NEW.playlist_id END;
      invitee := CASE WHEN TG_OP = 'DELETE' THEN OLD.invitee_account_id ELSE NEW.invitee_account_id END;
      FOR target_id IN SELECT account_id FROM (
        SELECT invitee AS account_id UNION
        SELECT p.owner_account_id FROM playlists p WHERE p.id=v_playlist_id
      ) recipients ORDER BY account_id
      LOOP PERFORM cuevo_publish_account_event(target_id, 'playlists'); END LOOP;
      PERFORM cuevo_publish_account_event(invitee, 'notifications');
      RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END $$;
    CREATE TRIGGER trg_playlist_invitations_account_stream
      AFTER INSERT OR UPDATE OR DELETE ON playlist_invitations
      FOR EACH ROW EXECUTE FUNCTION cuevo_playlist_invitation_trigger();

    CREATE FUNCTION cuevo_room_event_trigger()
    RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE v_room_id uuid; room_host uuid; is_public boolean; event_revision integer;
      event_type text; op_id uuid; payload jsonb; target_id uuid;
    BEGIN
      v_room_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.room_id ELSE NEW.room_id END;
      event_revision := CASE WHEN TG_OP = 'DELETE' THEN OLD.revision ELSE NEW.revision END;
      event_type := CASE WHEN TG_OP = 'DELETE' THEN OLD.event_type ELSE NEW.event_type END;
      op_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.operation_id ELSE NEW.operation_id END;
      payload := CASE WHEN TG_OP = 'DELETE' THEN OLD.payload ELSE NEW.payload END;
      SELECT host_account_id, visibility = 'public' INTO room_host, is_public
      FROM rooms WHERE id = v_room_id;
      IF room_host IS NOT NULL THEN
        FOR target_id IN SELECT account_id FROM (
          SELECT room_host AS account_id
          UNION SELECT m.account_id FROM room_memberships m WHERE m.room_id=v_room_id
          UNION SELECT i.invitee_account_id FROM room_invitations i WHERE i.room_id=v_room_id
          UNION SELECT p.account_id FROM profiles p WHERE is_public
        ) recipients ORDER BY account_id
        LOOP PERFORM cuevo_publish_account_event(target_id, 'rooms'); END LOOP;
      END IF;
      PERFORM pg_notify('cuevo_resource_events', json_build_object(
        'resourceType','room','resourceId',v_room_id,
        'eventId',CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END,
        'revision',event_revision,'eventType',event_type
      )::text);
      RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END $$;
    CREATE TRIGGER trg_room_events_notify AFTER INSERT ON room_events
      FOR EACH ROW EXECUTE FUNCTION cuevo_room_event_trigger();

    CREATE FUNCTION cuevo_playlist_visibility_trigger()
    RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE v_playlist_id uuid; owner_id uuid; public_before boolean; public_after boolean; target_id uuid;
    BEGIN
      v_playlist_id := CASE WHEN TG_OP='DELETE' THEN OLD.id ELSE NEW.id END;
      owner_id := CASE WHEN TG_OP='DELETE' THEN OLD.owner_account_id ELSE NEW.owner_account_id END;
      public_before := CASE WHEN TG_OP='INSERT' THEN false ELSE OLD.visibility='public' END;
      public_after := CASE WHEN TG_OP='DELETE' THEN false ELSE NEW.visibility='public' END;
      FOR target_id IN SELECT account_id FROM (
        SELECT owner_id AS account_id
        UNION SELECT p.account_id FROM profiles p WHERE public_before OR public_after
        UNION SELECT i.invitee_account_id FROM playlist_invitations i
          WHERE TG_OP <> 'DELETE' AND i.playlist_id=v_playlist_id
      ) recipients ORDER BY account_id
      LOOP PERFORM cuevo_publish_account_event(target_id, 'playlists'); END LOOP;
      RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
    END $$;
    CREATE TRIGGER trg_playlists_visibility_account_stream
      AFTER INSERT OR UPDATE OF visibility OR DELETE ON playlists
      FOR EACH ROW EXECUTE FUNCTION cuevo_playlist_visibility_trigger();

    CREATE FUNCTION cuevo_room_visibility_trigger()
    RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE v_room_id uuid; host_id uuid; public_before boolean; public_after boolean; target_id uuid;
    BEGIN
      v_room_id := CASE WHEN TG_OP='DELETE' THEN OLD.id ELSE NEW.id END;
      host_id := CASE WHEN TG_OP='DELETE' THEN OLD.host_account_id ELSE NEW.host_account_id END;
      public_before := CASE WHEN TG_OP='INSERT' THEN false ELSE OLD.visibility='public' AND OLD.status='active' END;
      public_after := CASE WHEN TG_OP='DELETE' THEN false ELSE NEW.visibility='public' AND NEW.status='active' END;
      FOR target_id IN SELECT account_id FROM (
        SELECT host_id AS account_id
        UNION SELECT p.account_id FROM profiles p WHERE public_before OR public_after
        UNION SELECT m.account_id FROM room_memberships m WHERE TG_OP <> 'DELETE' AND m.room_id=v_room_id
        UNION SELECT i.invitee_account_id FROM room_invitations i WHERE TG_OP <> 'DELETE' AND i.room_id=v_room_id
      ) recipients ORDER BY account_id
      LOOP PERFORM cuevo_publish_account_event(target_id, 'rooms'); END LOOP;
      RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
    END $$;
    CREATE TRIGGER trg_rooms_visibility_account_stream
      AFTER INSERT OR UPDATE OF visibility, status OR DELETE ON rooms
      FOR EACH ROW EXECUTE FUNCTION cuevo_room_visibility_trigger();

    CREATE FUNCTION cuevo_room_invitation_trigger()
    RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE v_room_id uuid; invitee uuid; target_id uuid;
    BEGIN
      v_room_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.room_id ELSE NEW.room_id END;
      invitee := CASE WHEN TG_OP = 'DELETE' THEN OLD.invitee_account_id ELSE NEW.invitee_account_id END;
      FOR target_id IN SELECT account_id FROM (
        SELECT invitee AS account_id UNION
        SELECT r.host_account_id FROM rooms r WHERE r.id=v_room_id
      ) recipients ORDER BY account_id
      LOOP PERFORM cuevo_publish_account_event(target_id, 'rooms'); END LOOP;
      PERFORM cuevo_publish_account_event(invitee, 'notifications');
      RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END $$;
    CREATE TRIGGER trg_room_invitations_account_stream AFTER INSERT OR UPDATE OR DELETE ON room_invitations
      FOR EACH ROW EXECUTE FUNCTION cuevo_room_invitation_trigger();

    CREATE FUNCTION cuevo_room_membership_trigger()
    RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE v_room_id uuid; v_account_id uuid; target_id uuid;
    BEGIN
      v_room_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.room_id ELSE NEW.room_id END;
      v_account_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.account_id ELSE NEW.account_id END;
      FOR target_id IN SELECT account_id FROM (
        SELECT v_account_id AS account_id
        UNION SELECT r.host_account_id FROM rooms r WHERE r.id=v_room_id
        UNION SELECT m.account_id FROM room_memberships m WHERE m.room_id=v_room_id
      ) recipients ORDER BY account_id
      LOOP PERFORM cuevo_publish_account_event(target_id, 'rooms'); END LOOP;
      RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END $$;
    CREATE TRIGGER trg_room_memberships_account_stream AFTER INSERT OR UPDATE OR DELETE ON room_memberships
      FOR EACH ROW EXECUTE FUNCTION cuevo_room_membership_trigger();
    """)


def downgrade() -> None:
    op.execute("""
    DROP TRIGGER IF EXISTS trg_room_memberships_account_stream ON room_memberships;
    DROP TRIGGER IF EXISTS trg_rooms_visibility_account_stream ON rooms;
    DROP TRIGGER IF EXISTS trg_playlists_visibility_account_stream ON playlists;
    DROP TRIGGER IF EXISTS trg_room_invitations_account_stream ON room_invitations;
    DROP TRIGGER IF EXISTS trg_room_events_notify ON room_events;
    DROP TRIGGER IF EXISTS trg_playlist_invitations_account_stream ON playlist_invitations;
    DROP TRIGGER IF EXISTS trg_playlist_deletions_notify ON playlist_deletions;
    DROP TRIGGER IF EXISTS trg_playlist_events_notify ON playlist_events;
    DROP TRIGGER IF EXISTS trg_friendships_account_stream ON friendships;
    DROP TRIGGER IF EXISTS trg_notifications_account_stream ON notifications;
    DROP FUNCTION IF EXISTS cuevo_room_membership_trigger();
    DROP FUNCTION IF EXISTS cuevo_room_visibility_trigger();
    DROP FUNCTION IF EXISTS cuevo_playlist_visibility_trigger();
    DROP FUNCTION IF EXISTS cuevo_room_invitation_trigger();
    DROP FUNCTION IF EXISTS cuevo_room_event_trigger();
    DROP FUNCTION IF EXISTS cuevo_playlist_invitation_trigger();
    DROP FUNCTION IF EXISTS cuevo_playlist_deletion_trigger();
    DROP FUNCTION IF EXISTS cuevo_playlist_event_trigger();
    DROP FUNCTION IF EXISTS cuevo_friendship_stream_trigger();
    DROP FUNCTION IF EXISTS cuevo_notification_stream_trigger();
    DROP FUNCTION IF EXISTS cuevo_publish_account_event(uuid, text);
    """)
    op.drop_index("ix_account_stream_events_account_cursor", table_name="account_stream_events")
    op.drop_table("account_stream_events")
    op.drop_table("account_stream_cursors")
    op.drop_column("playlist_deletions", "authorized_account_ids")
