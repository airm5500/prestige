-- 24/12 : lien entre l'envoi d'une facture par WhatsApp et son message (whatsapp_message.message_id).
-- WhatsApp Web met le message en file : la liste des factures montre « En attente » jusqu'au depart reel, puis suit
-- un refus eventuel. Les envois anterieurs n'ont pas de lien : leur statut reste celui enregistre.
ALTER TABLE t_facture_envoi
    ADD COLUMN IF NOT EXISTS `str_MESSAGE_ID` VARCHAR(200) NULL;
