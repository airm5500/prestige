/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service;

import commonTasks.dto.ClotureVenteParams;
import commonTasks.dto.Params;
import commonTasks.dto.SalesStatsParams;
import commonTasks.dto.SummaryDTO;
import commonTasks.dto.TicketDTO;
import commonTasks.dto.TiersPayantParams;
import commonTasks.dto.TvaDTO;
import commonTasks.dto.VenteDTO;
import commonTasks.dto.VenteDetailsDTO;
import dal.TPreenregistrement;
import dal.TPreenregistrementDetail;
import dal.TUser;
import java.io.IOException;
import java.time.LocalDate;
import java.util.List;
import javax.ejb.Local;
import org.json.JSONException;
import org.json.JSONObject;

/**
 *
 * @author Kobena
 */
@Local
public interface SalesStatsService {

    JSONObject getListeTPreenregistrement(SalesStatsParams params) throws JSONException;

    long countListeTPreenregistrement(SalesStatsParams params);

    JSONObject delete(String venteId) throws JSONException;

    /**
     * Archive puis supprime les ventes en attente de LA VEILLE, jamais validees.
     *
     * Elles sortaient de l'ecran au changement de journee sans laisser de trace, et rien ne les supprimait : elles
     * restaient indefiniment en base, invisibles. Elles apparaissent desormais dans "Suppressions de vente" avec leurs
     * produits, sous l'operateur "Systeme".
     *
     * @return nombre de ventes traitees
     */
    int supprimerVentesAttenteExpirees();

    JSONObject trash(String venteId, String statut) throws JSONException;

    JSONObject findVenteById(String venteId) throws JSONException;

    JSONObject reloadVenteById(String venteId) throws JSONException;

    /** Liste des preventes selon les criteres de la liste (recherche, statut, type) : meme population que l'ecran. */
    java.util.List<commonTasks.dto.VenteDTO> listePreVentes(SalesStatsParams params);

    JSONObject setModeReglementAttente(String venteId, String typeReglementId) throws JSONException;

    /**
     * Produits des ventes en attente correspondant aux filtres. parVente=true : tri chronologique par vente ;
     * parVente=false : liste complete triee par ordre alphabetique des produits.
     */
    java.util.List<rest.service.dto.PreventeProduitDTO> preventesProduits(SalesStatsParams params, boolean parVente);

    /**
     * Plan du 21/12, points 1 et 2 : vente non validee a controler sur papier ; null si inconnue, deja validee ou hors
     * de la vue du compte.
     */
    rest.report.pdf.BonControleVentePdf.Vente bonControle(String venteId);

    /** Ids produits distincts des ventes en attente correspondant aux filtres. */
    java.util.Set<String> preventesProduitIds(SalesStatsParams params);

    JSONObject annulations(SalesStatsParams params) throws JSONException;

    /**
     * Plan du 14/11, point 10 : liste des ventes annulees avec le motif de chaque vente ; motif non vide = seulement
     * les ventes de ce motif ; triMotif = motifs les plus utilises d'abord.
     */
    default JSONObject annulations(SalesStatsParams params, String motif, boolean triMotif) throws JSONException {
        return annulations(params);
    }

    long countListeAnnulations(SalesStatsParams params);

    JSONObject listeVentes(SalesStatsParams params) throws JSONException;

    List<VenteDTO> listeVentesReport(SalesStatsParams params);

    long countListeVentes(SalesStatsParams params);

    JSONObject tvasViewData(Params params) throws JSONException;

    TPreenregistrement findOneById(String venteId);

    List<TvaDTO> tvasRapport(Params params);

    List<TvaDTO> tvasRapportJournalier(Params params);

    List<VenteDetailsDTO> venteDetailsByVenteId(String venteId);

    List<VenteDTO> annulationVente(SalesStatsParams params);

    JSONObject modifiertypevente(String venteId, ClotureVenteParams params) throws JSONException;

    List<TiersPayantParams> venteTierspayantData(String venteId);

    JSONObject chargerClientLorsModificationVnete(String venteId) throws JSONException;

    TicketDTO getVenteById(String venteId);

    TicketDTO getVenteById(TPreenregistrement p);

    long montantVenteAnnulees(SalesStatsParams params);

    List<TvaDTO> tvasRapport0(Params params);

    List<VenteDTO> findAllVenteOrdonnancier(String medecinId, String dtStart, String dtEnd);

    /**
     * Le registre de l'ordonnancier, filtre en plus par un mot cherche dans le nom du client ou la reference de la
     * vente.
     *
     * @param query
     *            mot cherche ; vide ou {@code null} ne filtre rien
     */
    List<VenteDTO> findAllVenteOrdonnancier(String medecinId, String dtStart, String dtEnd, String query);

    /**
     * Le meme registre, en choisissant si chaque vente embarque ou non ses produits.
     *
     * <p>
     * La grille n'affiche pas les produits : les charger pour toutes les ventes de la periode alourdit le chargement
     * sans servir a rien, puisque l'utilisateur n'en consulte qu'une a la fois, par le bouton « Voir detail ». Les
     * editions et l'export, eux, en ont besoin : ils lisent le registre produit par produit.
     * </p>
     *
     * @param avecProduits
     *            {@code false} pour la grille, {@code true} pour les editions et l'export
     */
    List<VenteDTO> findAllVenteOrdonnancier(String medecinId, String dtStart, String dtEnd, String query,
            boolean avecProduits);

    /**
     * Retour du 05/11 : historique des ventes des produits sensibles ou de l'ordonnancier (voir
     * rest.service.impl.HistoriqueOrdonnancier). {@code limit <= 0} : toutes les lignes (exports).
     *
     * @return {@code total} et {@code data}
     */
    JSONObject historiqueOrdonnancier(java.time.LocalDate du, java.time.LocalDate au, String produit, String categorie,
            int start, int limit);

    /**
     * Les produits d'une vente qui entrent dans l'ordonnancier : soumis a ordonnance ET porteurs d'un code tableau.
     * C'est ce que le bouton « Voir detail » de l'ordonnancier va chercher, pour la seule vente choisie.
     */
    List<VenteDetailsDTO> produitsOrdonnancier(String venteId);

    JSONObject findAllVenteOrdonnancier(String medecinId, String dtStart, String dtEnd, String query, int start,
            int limit) throws JSONException;

    List<TvaDTO> tvaRapport(Params params);

    List<TvaDTO> tvaRapportJournalier(Params params);

    JSONObject tvasData(Params params) throws JSONException;

    List<VenteDetailsDTO> getArticlesVendus(SalesStatsParams params);

    JSONObject articlesVendus(SalesStatsParams params) throws JSONException;

    List<VenteDetailsDTO> getArticlesVendusRecap(SalesStatsParams params);

    JSONObject articlesVendusRecap(SalesStatsParams params) throws JSONException;

    JSONObject articleVendusASuggerer(SalesStatsParams params, boolean isReappro) throws JSONException;

    List<TPreenregistrementDetail> venteDetailByVenteId(String venteId);

    VenteDTO findVenteDTOById(String venteId);

    List<VenteDetailsDTO> annulationVentePlus(SalesStatsParams params);

    List<TvaDTO> tvasDataReport(Params params);

    List<TvaDTO> tvasRapportVNO(Params params);

    JSONObject tvasViewData2(Params params) throws JSONException;

    List<TvaDTO> tvasRapport2(Params params);

    List<TvaDTO> donneesTvas2(LocalDate dtStart, LocalDate dtEnd, boolean checked, String emplacementId);

    List<TvaDTO> tvasRapportVNO2(Params params);

    List<TvaDTO> tvasRapport20(Params params);

    List<TvaDTO> tvaRapport2(Params params);

    List<TvaDTO> tvasRapportJournalier2(Params params);

    SummaryDTO summarySales(SalesStatsParams params);

    List<VenteDTO> listVentes(SalesStatsParams params);

    List<VenteDTO> venteAvecRemise(SalesStatsParams params);

    rest.service.dto.VenteDTO getOne(String id);

    long montantDepot(SalesStatsParams params);

    JSONObject getPreVentes(SalesStatsParams params);

    JSONObject getOpenAvoirsCount(dal.TUser user, boolean showAll, boolean showAllActivities);

    JSONObject getVenteTerminees(SalesStatsParams params);

    List<VenteDTO> getListTerminees(SalesStatsParams params);

    /** Retours du 10/10 : postes connus des ventes des six derniers mois (saisie ou encaissement). */
    JSONObject postesDesVentes();

    byte[] exportArticlesVendusRecapCsv(SalesStatsParams params) throws IOException;

    byte[] exportArticlesVendusRecapExcel(SalesStatsParams params) throws IOException;

    /** Plan du 03/12, point 18 : liste des articles vendus (recap) au format de l'export d'une suggestion. */
    byte[] exportArticlesVendusRecapFormatCommande(SalesStatsParams params) throws IOException;

    JSONObject createInventaire(SalesStatsParams params);

    JSONObject createInventaireFromOneDevis(TUser u, String devisId) throws JSONException;

}
