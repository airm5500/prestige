package filter;

import dal.TUser;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Locale;
import java.util.Set;
import java.util.logging.Level;
import java.util.logging.Logger;
import javax.annotation.Priority;
import javax.ejb.EJB;
import javax.ws.rs.Priorities;
import javax.ws.rs.container.ContainerRequestContext;
import javax.ws.rs.container.ContainerRequestFilter;
import javax.ws.rs.container.ContainerResponseContext;
import javax.ws.rs.container.ContainerResponseFilter;
import javax.ws.rs.core.Response;
import javax.ws.rs.ext.Provider;
import rest.service.SessionHelperService;
import rest.service.mobile.SynchroTerminalRegles;
import rest.service.mobile.SynchroTerminalService;

/**
 * Synchronisations des terminaux (05/12/2026, docs/notices/SYNCHRONISATIONS_TERMINAUX.md).
 * <p>
 * Pour une ecriture (POST, PUT, DELETE, PATCH) venue de la file d'un terminal, c'est-a-dire portant {@code X-Officine}
 * ou {@code X-Saisie-Le} :
 * <ul>
 * <li>{@code X-Officine} different de l'identifiant de cette base : refus 409 {@code AUTRE_OFFICINE} AVANT la route,
 * rien n'est ecrit ; le terminal garde l'operation ;</li>
 * <li>{@code X-Saisie-Le} plus ancien que {@code KEY_SYNCHRO_AGE_MAX_HEURES} (0 : aucune limite) : refus 409
 * {@code TROP_ANCIENNE}, rien n'est ecrit ;</li>
 * <li>dans tous les cas, une ligne dans {@code t_synchro_terminal} : recue, deja recue (cle deja connue) ou refusee,
 * avec le code du refus. Jamais le corps de la requete.</li>
 * </ul>
 * Sans ces en-tetes : rien ne change. Place apres {@link AuthenticationFilter} (priorite USER) : l'utilisateur est
 * connu, et un appel sans session est refuse avant d'arriver ici (rien n'est journalise pour lui).
 */
@Provider
@Priority(Priorities.USER + 50)
public class SynchronisationTerminalFilter implements ContainerRequestFilter, ContainerResponseFilter {

    private static final Logger LOG = Logger.getLogger(SynchronisationTerminalFilter.class.getName());
    private static final Set<String> LECTURES = Set.of("GET", "HEAD", "OPTIONS");
    static final String PROPRIETE = "prestige.synchroTerminal";
    static final String ANNONCE = "v1/app-vente/synchronisation/";

    @EJB
    private SynchroTerminalService service;
    @EJB
    private SessionHelperService sessionHelperService;

    @Override
    public void filter(ContainerRequestContext requete) {
        String methode = requete.getMethod();
        if (methode == null || LECTURES.contains(methode.toUpperCase(Locale.ROOT)) || service == null) {
            return;
        }
        String officine = requete.getHeaderString(SynchroTerminalRegles.EN_TETE_OFFICINE);
        String saisie = requete.getHeaderString(SynchroTerminalRegles.EN_TETE_SAISIE_LE);
        if (!SynchroTerminalRegles.depuisFile(officine, saisie)) {
            return;
        }
        String chemin = requete.getUriInfo().getPath();
        if (chemin != null && chemin.replaceFirst("^/", "").startsWith(ANNONCE)) {
            // l'annonce de la file n'est pas une operation de la file : ni refus, ni journal
            return;
        }
        try {
            if (!service.disponible()) {
                return;
            }
            LocalDateTime maintenant = LocalDateTime.now();
            SynchroTerminalService.Envoi e = new SynchroTerminalService.Envoi();
            e.debut = System.nanoTime();
            e.recuLe = maintenant;
            e.saisieLe = SynchroTerminalRegles.saisieLe(saisie, ZoneId.systemDefault());
            e.appareil = SynchroTerminalRegles
                    .appareil(requete.getHeaderString(SynchroTerminalRegles.EN_TETE_APPAREIL));
            e.poste = util.ContexteRequete.nomPoste(decoder(requete.getHeaderString("X-Poste")));
            TUser u = sessionHelperService == null ? null : sessionHelperService.getCurrentUser();
            e.utilisateurId = u == null ? null : u.getLgUSERID();
            e.chemin = chemin;
            e.typeOperation = SynchroTerminalRegles.typeOperation(chemin);
            e.route = SynchroTerminalRegles.route(methode, chemin);
            e.cle = SynchroTerminalRegles.cle(requete.getHeaderString(SynchroTerminalRegles.EN_TETE_CLIENT_REF));
            e.officineOrigine = officine == null || officine.trim().isEmpty() ? null
                    : SynchroTerminalRegles.officine(officine) == null ? "(invalide)"
                            : SynchroTerminalRegles.officine(officine);
            e.officineOrigineNom = SynchroTerminalRegles
                    .nom(requete.getHeaderString(SynchroTerminalRegles.EN_TETE_OFFICINE_NOM));
            int ageMax = service.ageMaxHeures();
            String refus = SynchroTerminalRegles.refus(service.officineId(), officine, e.saisieLe, ageMax, maintenant);
            e.cleDejaConnue = refus == null && service.cleDejaConnue(e.cle, e.typeOperation, e.route);
            requete.setProperty(PROPRIETE, e);
            if (refus != null) {
                requete.abortWith(Response.status(SynchroTerminalRegles.STATUT_REFUS).type("application/json")
                        .entity(SynchroTerminalRegles.corpsRefus(refus, service.officineNom(), ageMax).toString())
                        .build());
            }
        } catch (RuntimeException ex) {
            // le suivi ne doit jamais bloquer une operation : en cas de panne, l'envoi passe comme avant
            LOG.log(Level.WARNING, "synchronisation du terminal : controle impossible, envoi laisse passer", ex);
            requete.removeProperty(PROPRIETE);
        }
    }

    @Override
    public void filter(ContainerRequestContext requete, ContainerResponseContext reponse) {
        Object p = requete.getProperty(PROPRIETE);
        if (!(p instanceof SynchroTerminalService.Envoi)) {
            return;
        }
        SynchroTerminalService.Envoi e = (SynchroTerminalService.Envoi) p;
        try {
            int statut = reponse.getStatus();
            SynchroTerminalRegles.Resultat r = SynchroTerminalRegles.resultat(statut, texte(reponse.getEntity()),
                    e.cleDejaConnue, e.chemin);
            service.journaliser(e, r, statut);
        } catch (RuntimeException ex) {
            LOG.log(Level.WARNING, "synchronisation du terminal : journal impossible", ex);
        }
    }

    private static String texte(Object entite) {
        if (entite instanceof String) {
            return (String) entite;
        }
        if (entite instanceof org.json.JSONObject) {
            return entite.toString();
        }
        if (entite instanceof rest.Result) {
            // ResultFactory (retours fournisseur...) : seuls success et msg comptent ici, jamais les donnees
            rest.Result<?> r = (rest.Result<?>) entite;
            return new org.json.JSONObject().put("success", r.isSuccess())
                    .put("msg", r.getMsg() == null ? org.json.JSONObject.NULL : r.getMsg()).toString();
        }
        if (entite instanceof byte[] && ((byte[]) entite).length < 2_000_000) {
            return new String((byte[]) entite, java.nio.charset.StandardCharsets.UTF_8);
        }
        return null;
    }

    private static String decoder(String v) {
        if (v == null) {
            return null;
        }
        try {
            return java.net.URLDecoder.decode(v, "UTF-8");
        } catch (Exception e) {
            return v;
        }
    }
}
