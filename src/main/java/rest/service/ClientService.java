/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package rest.service;

import commonTasks.dto.AyantDroitDTO;
import commonTasks.dto.ClientDTO;
import commonTasks.dto.ClientLambdaDTO;
import commonTasks.dto.TiersPayantDTO;
import commonTasks.dto.TiersPayantParams;
import commonTasks.dto.VenteTiersPayantsDTO;
import dal.TClient;
import dal.TCompteClientTiersPayant;
import dal.TTiersPayant;
import java.io.IOException;
import java.util.List;
import javax.ejb.Local;
import org.json.JSONException;
import org.json.JSONObject;

/**
 *
 * @author Kobena
 */
@Local
public interface ClientService {

    /**
     * Controle de saisie du client rapide (07/10) : message a afficher si la fiche est refusee (nom et prenom vides,
     * texte trop long pour la base, type de client inconnu), sinon null.
     */
    String controleClientRapide(ClientLambdaDTO clientLambda);

    TClient createClient(ClientLambdaDTO clientLambda);

    List<ClientLambdaDTO> findClientLambda(String query);

    /** Retours du 13/10 (point 11) : mode « commence » (defaut) ou « contient ». */
    List<ClientLambdaDTO> findClientLambda(String query, String mode);

    List<ClientDTO> clientDifferes(String query, String empl);

    List<ClientDTO> clientDiffere(String query, String empl);

    List<ClientDTO> findClientAssurance(String query, String typeClientId);

    List<ClientDTO> findClientAssurance(String query, String typeClientId, String mode);

    List<TiersPayantParams> findTiersPayantByClientId(String clientId);

    List<TiersPayantParams> findTiersPayantByClientIdExcludeRo(String clientId);

    /**
     * Effet qu'aurait le retrait de ce lien client / tiers-payant, sans rien ecrire (texte du bouton « Retirer ») :
     * {@code effet} (SIMPLE, PROMOTION, DESACTIVATION_CLIENT, INTROUVABLE), {@code promu}, {@code refus}.
     */
    org.json.JSONObject effetRetraitTiersPayant(String lienId);

    /**
     * Retire un tiers-payant du client, en une seule transaction : dernier lien actif, le client est desactive ;
     * principal retire, le complementaire suivant passe en priorite 1. Refuse si des ventes non reglees utilisent ce
     * lien. Renvoie {@code success} et {@code msg}.
     */
    org.json.JSONObject retirerTiersPayant(String lienId);

    List<TiersPayantDTO> findTiersPayants(String query, String type);

    List<TiersPayantDTO> findTiersPayants(String query, String type, Boolean carnetDepot);

    /** Retour du 22/11 : avec groupeId, seulement les tiers payants de ce groupe (facturation). */
    List<TiersPayantDTO> findTiersPayants(String query, String type, Boolean carnetDepot, Integer groupeId);

    List<AyantDroitDTO> findAyantDroitByClientId(String clientId, String query);

    JSONObject addAyantDroitToClient(AyantDroitDTO ayantDroit) throws JSONException;

    JSONObject findClientAssuranceById(String clientId, String venteId) throws JSONException;

    JSONObject updateCreateClientCarnet(ClientDTO client) throws JSONException;

    JSONObject createClient(ClientLambdaDTO clientLambda, String venteId) throws JSONException;

    JSONObject updateOrCreateClientAssurance(ClientDTO client) throws JSONException;

    TCompteClientTiersPayant updateOrCreateClientAssurance(TClient client, TTiersPayant tpId, int taux)
            throws Exception;

    void updateCompteClientTiersPayantEncourAndPlafond(String venteId);

    JSONObject addNewTiersPayantToClient(TiersPayantDTO tiersPayantDTO, String clientId, String typeTiersPayantId,
            int taux) throws JSONException;

    JSONObject updateClientInfos(ClientDTO client, String id);

    JSONObject updateAyantDroitInfos(AyantDroitDTO ayantDroitDTO);

    TCompteClientTiersPayant updateOrCreateClientAssurance(TClient client, TTiersPayant tpId, int taux,
            TCompteClientTiersPayant old) throws Exception;

    JSONObject ventesTiersPayants(String query, String dtStart, String dtEnd, String tiersPayantId, String groupeId,
            String typeTp, int start, int limit);

    List<VenteTiersPayantsDTO> ventesTiersPayants(String query, String dtStart, String dtEnd, String tiersPayantId,
            String groupeId, String typeTp, int start, int limit, boolean all);

    JSONObject fetchClients(String query, String typeClientId, int start, int limit);

    byte[] generate(boolean isGroupe, String query, String dtStart, String dtEnd, String tiersPayantId, String groupeId,
            String typeTp) throws IOException;

    void updateTiersPayantPriority(TClient tc, List<TiersPayantParams> tierspayants);

    /**
     * Liste paginee des clients pour l'ecran Gestion des Clients, en remplacement de la JSP
     * webservices/configmanagement/client/ws_data.jsp : memes cles JSON et memes regles que
     * bll.clientManagement.getClients, mais avec des requetes regroupees par page au lieu de plusieurs requetes par
     * ligne. actifs=true : statut enable (comportement historique) ; false : les desactives. btnDelete / btnDesactiver
     * : privileges de l'utilisateur connecte (calcules dans la ressource depuis la session).
     */
    /**
     * Import de clients standards depuis un fichier, en trois etapes selon {@code ecrire} : analyse des colonnes
     * ({@code null}), controle ligne a ligne sans ecriture ({@code FALSE}), puis ecriture des lignes retenues
     * ({@code TRUE}).
     */
    JSONObject importerClients(dal.TUser operateur, String nomFichier, byte[] contenu,
            java.util.Map<String, String> champs, Boolean ecrire, boolean avecCorrespondance);

    /**
     * Nom du client standard portant deja ce numero, ou {@code null} si le numero est libre. Le numero attendu est deja
     * normalise (format local a dix chiffres).
     */
    String clientStandardPortantLeNumero(String telephoneLocal);

    /** Pose le numero de telephone normalise sur un client. */
    void enregistrerTelephone(String clientId, String telephoneLocal);

    JSONObject listClients(String search, String typeClientId, boolean actifs, boolean btnDelete, boolean btnDesactiver,
            int start, int limit);

    JSONObject listClients(String search, String typeClientId, boolean actifs, boolean btnDelete, boolean btnDesactiver,
            int start, int limit, String mode);

    /** Consentement SMS / WhatsApp de la fiche client (point 2) : {success, consentSms: true|false|null}. */
    org.json.JSONObject lireConsentement(String clientId);

    /** Enregistre le consentement (null = non renseigne). */
    org.json.JSONObject enregistrerConsentement(String clientId, Boolean consent);

    /** Plan du 14/12, point 8 : interdiction de servir le client (lecture). */
    org.json.JSONObject lireInterdiction(String clientId);

    /** Plan du 14/12, point 8 : interdiction de servir le client (enregistrement). */
    org.json.JSONObject enregistrerInterdiction(String clientId, boolean interdit);
}
