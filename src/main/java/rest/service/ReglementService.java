/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service;

import commonTasks.dto.ClotureVenteParams;
import commonTasks.dto.DelayedDTO;
import commonTasks.dto.Params;
import commonTasks.dto.ReglementCarnetDTO;
import dal.TUser;
import java.time.LocalDate;
import java.util.List;
import javax.ejb.Local;
import org.json.JSONException;
import org.json.JSONObject;
import rest.service.dto.DossierReglementDTO;

/**
 *
 * @author DICI
 */
@Local
public interface ReglementService {

    JSONObject listeDifferesData(Params params, boolean pairclient) throws JSONException;

    List<DelayedDTO> listeDifferes(Params params, boolean pairclient);

    JSONObject reglerDiffereAllV2(ClotureVenteParams clotureVenteParams) throws JSONException;

    JSONObject reglerDiffereV2(ClotureVenteParams clotureVenteParams) throws JSONException;

    JSONObject reglementsDifferes(LocalDate dtStart, LocalDate dtEnd, boolean checked, String clientId)
            throws JSONException;

    List<DelayedDTO> reglementsDifferesDto(LocalDate dtStart, LocalDate dtEnd, boolean checked, String emplacementId,
            String clientId);

    JSONObject detailsReglmentDiffere(String refReglement) throws JSONException;

    boolean checkCaisse(TUser user);

    JSONObject faireReglementCarnetDepot(ReglementCarnetDTO reglementCarnetDTO, TUser user);

    /** Demande du 13/12 : le montant saisi s'eloigne-t-il des reglements habituels du carnet ? */
    JSONObject controleMontantCarnetDepot(String tiersPayantId, long montant);

    List<DossierReglementDTO> listeReglementFactures(String dtStart, String dtEnd, String tiersPayantId);

    /**
     * Releve des differes (onglet « Solde », retours du 07/10) : solde au debut, ventes differees (debit) et reglements
     * (credit) de la periode, solde apres chaque operation et solde de fin de chaque mois.
     */
    JSONObject releveDifferes(LocalDate du, LocalDate au, String clientId);

    /** Plan du 10/11, point 4 : volet de droite de l'onglet « Solde », produits d'une vente differee. */
    JSONObject detailVenteReleve(String venteId);

    /** Plan du 10/11, point 4 : volet de droite de l'onglet « Solde », detail d'un reglement de differe. */
    JSONObject detailReglementReleve(String dossierId);
}
