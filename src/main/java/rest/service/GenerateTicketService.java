/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service;

import commonTasks.dto.ClotureVenteParams;
import commonTasks.dto.Params;
import dal.TPreenregistrement;
import dal.TPreenregistrementCompteClientTiersPayent;
import dal.TPreenregistrementDetail;
import dal.TUser;
import java.util.List;
import javax.ejb.Local;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.dto.TicketRecapWrapper;

/**
 *
 * @author Kobena
 */
@Local

public interface GenerateTicketService {

    JSONObject lunchPrinterForTicket(String idVente) throws JSONException;

    String buildLineBarecode(String data);

    JSONObject printerForTicket(String p, TUser user) throws JSONException;

    JSONObject lunchPrinterForTicket(ClotureVenteParams clotureVenteParams) throws JSONException;

    JSONObject lunchPrinterForTicketVo(ClotureVenteParams clotureVenteParams) throws JSONException;

    JSONObject lunchPrinterForTicketDepot(ClotureVenteParams clotureVenteParams) throws JSONException;

    JSONObject lunchPrinterForTicketVo(String p) throws JSONException;

    /**
     * Ticket synthetique d'une prevente : reference, date, heure, vendeur, montants selon le type de vente et QR code
     * encodant l'identifiant. Sans les produits. Sert a l'impression a l'enregistrement et a la reimpression.
     */
    JSONObject imprimerTicketPrevente(String venteId) throws JSONException;

    JSONObject ticketReglementDiffere(String idDossier) throws JSONException;

    List<TPreenregistrementDetail> listeVenteByIdVente(String id);

    List<TPreenregistrementCompteClientTiersPayent> listeVenteTiersPayantsByIdVente(String id);

    List<String> generateDataSeller(TPreenregistrement p);

    /** Ticket de reimpression de la vente, construit sans l'imprimer (tests de rapprochement du 05/11). */
    List<rest.service.ticket.TicketDocument> apercuTicketVo(String id) throws JSONException;

    /**
     * Pointage des bons (15/11) : le meme ticket, avec le detail de chaque ligne (prix de reference, taux, part) meme
     * quand KEY_LIGNE_COMPTANT_VO vaut 0. Lecture seule, rien n'est imprime.
     */
    List<rest.service.ticket.TicketDocument> apercuTicketVoDetaille(String id) throws JSONException;

    /**
     * Ticket client combine (vente assurance + vente comptant liee) construit sans l'imprimer, par le meme chemin que
     * la cloture (tests de rapprochement du cas 1). Vide sans vente liee.
     */
    List<rest.service.ticket.TicketDocument> apercuTicketCombine(String voId);

    /**
     * Plan du 29/11, point 9 : reedition depuis « Ventes terminees ». Vente assurance liee : son ticket seul ; vente
     * comptant liee : le ticket client combine seul ; vente sans vente liee : reimpression habituelle.
     */
    JSONObject reeditionVentesTerminees(String id) throws JSONException;

    /** Meme reedition, construite sans impression (tests de rapprochement). */
    List<rest.service.ticket.TicketDocument> apercuReeditionVentesTerminees(String id) throws JSONException;

    /**
     * Plan du 19/11, point 8 : ticket de la vente modifiee (vente d'origine, vente modifiee, differences, reglement),
     * imprime.
     */
    JSONObject imprimerTicketVenteModifiee(String id) throws JSONException;

    /** Plan du 19/11, point 8 : le meme ticket, construit sans impression (apercu, rapprochement). */
    List<rest.service.ticket.TicketDocument> apercuTicketVenteModifiee(String id) throws JSONException;

    /**
     * Tickets de la premiere impression d'une vente assurance (appel de l'ecran apres la cloture, avec ses parametres),
     * construits sans les imprimer : test de la monnaie des ventes liees du 08/11.
     */
    List<rest.service.ticket.TicketDocument> apercuTicketVoCloture(ClotureVenteParams clotureVenteParams)
            throws JSONException;

    /** Plan du 23/12, point 5 : idem pour une vente au comptant (nombre d'exemplaires de la premiere impression). */
    List<rest.service.ticket.TicketDocument> apercuTicketVnoCloture(ClotureVenteParams clotureVenteParams)
            throws JSONException;

    /** Idem pour une vente au comptant (tests de rapprochement des promotions, audit 05 PR-01). */
    List<rest.service.ticket.TicketDocument> apercuTicketVno(String id) throws JSONException;

    /** Ticket monnaie, lot 5 : reimpression (DUPLICATA) du ticket monnaie remis a sa creation. */
    JSONObject reimprimerTicketMonnaie(String numero) throws JSONException;

    /** Plan du 04/12, point 2 : DUPLICATA du menu « Tickets monnaie » avec un nouveau code de controle. */
    JSONObject reimprimerTicketMonnaie(String numero, boolean nouveauCode) throws JSONException;

    /** Meme ticket, construit sans impression ni trace. */
    List<rest.service.ticket.TicketDocument> apercuTicketMonnaie(String numero) throws JSONException;

    /** Lot 5b : inventaire valide des tickets monnaie, relu tel qu'il a ete fige (identique a chaque impression). */
    JSONObject imprimerInventaireTicketMonnaie(String inventaireId) throws JSONException;

    List<rest.service.ticket.TicketDocument> apercuInventaireTicketMonnaie(String inventaireId) throws JSONException;

    /** Ticket monnaie, lot 4 : justificatif d'un remboursement (ORIGINAL, puis DUPLICATA). */
    JSONObject imprimerRemboursementTicketMonnaie(String mouvementId) throws JSONException;

    /** Plan du 27/12, point 6 : ticket de validation d'un avoir (produits remis au client). */
    JSONObject imprimerTicketAvoirValide(String venteId) throws JSONException;

    /** Meme justificatif, construit sans impression ni trace (tests de rapprochement). */
    List<rest.service.ticket.TicketDocument> apercuRemboursementTicketMonnaie(String mouvementId) throws JSONException;

    /**
     * Demande 63 : tickets d'une vente ({@code vno}, {@code vo}) ou d'une prevente ({@code prevente}), dans l'ordre
     * d'impression, construits comme la reimpression du poste, au modele et aux reglages de la largeur {@code papierMm}
     * (58 ou 80), sans rien envoyer a l'imprimante. Liste vide pour un type inconnu.
     */
    List<rest.service.ticket.TicketDocument> documentsTicket(String type, String id, int papierMm) throws JSONException;

    /** Plan du 08/12, point 7 : largeur du rouleau de l'imprimante du poste, 80 mm si aucune. */
    int largeurPapierPoste();

    /** Reglages appliques par {@link #documentsTicket} a ce modele et cette largeur (toujours le nouveau modele). */
    rest.service.ticket.ReglagesTicket reglagesImage(rest.service.ticket.ModeleTicket modele, int papierMm);

    List<rest.service.ticket.TicketDocument> apercuTicketReglementDiffere(String idDossier) throws JSONException;

    List<String> generateDataVenteSupprime(TPreenregistrement p);

    List<String> generateDataTiersPayant(TPreenregistrement p);

    List<String> generateDataTiersPayant(TPreenregistrement p, List<TPreenregistrementCompteClientTiersPayent> lstT);

    JSONObject lunchPrinterForTicketDepot(String id) throws JSONException;

    JSONObject ticketZ(Params params) throws JSONException;

    JSONObject ticketReglementCarnet(String idDossier) throws JSONException;

    void printMvtCaisse(String mvtCaisseId, TUser user);

    JSONObject fetchTicketZ(Params params) throws JSONException;

    TicketRecapWrapper buildTicketZ(Params params);

    JSONObject printReglementFacture(String lgDossierReglementId, TUser user);

    /** Plan du 21/11, point 8.1 : renvoie l'etat de l'envoi (« Envoyé », « Échec », « Non envoyé : motif »). */
    String sendToSms(Params params) throws JSONException;

    /**
     * Plan du 08/11, point 19 : ticket Z par WhatsApp (numero du SMS, texte seul) ; success, simule, statut, message.
     */
    JSONObject sendToWhatsApp(Params params);

    /** Ticket RNE (22/12) : reimpression du recu RNE d'une vente. */
    org.json.JSONObject reimprimerRecuRne(String venteId);
}
