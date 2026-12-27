package rest.service.extranet.commun;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.json.JSONObject;
import rest.service.extranet.commun.FauxExtranet.Appel;
import rest.service.extranet.commun.FauxExtranet.Reponse;

/**
 * Faux site TEDIS local, d'apres le programme public du site reconstruit (releve du 27/12) : page sans formulaire,
 * programme qui porte les reglages, connexion par jeton, operations de lecture. Aucune valeur reelle.
 */
public final class FauxTedis implements AutoCloseable {

    public static final String IDENTIFIANT = " Pharma Essai ";
    public static final String MOT_DE_PASSE = "Mdp&=é+ %\"essai";
    public static final String CLE = "sb_publishable_essai_local";
    /** SHA-256(« CI:pharmaessai »), 32 premiers caracteres : calcule hors du code teste (sha256sum). */
    public static final String ADRESSE = "00be491b165a72387c667ee89cee0228@en-ligne.invalid";

    public final FauxExtranet serveur = new FauxExtranet();
    /** Jetons delivres ; seul le dernier est valable. */
    public final AtomicInteger jetons = new AtomicInteger();

    public FauxTedis() throws Exception {
        this(null);
    }

    /**
     * @param donnees
     *            adresse du serveur de donnees annoncee par le programme (null : ce serveur).
     */
    public FauxTedis(String donnees) throws Exception {
        serveur.route("/",
                Reponse.html("<!doctype html><html><head><title>Extranet</title>"
                        + "<script type=\"module\" crossorigin src=\"/assets/index-C8AU0CFR.js\"></script></head>"
                        + "<body><div id=\"root\"></div></body></html>"));
        serveur.route("/assets/index-C8AU0CFR.js", new Reponse(200, "text/javascript",
                ("const jn={VITE_FILIALE_CODE:\"CI\",VITE_GPHARMA_CLE:\"" + CLE
                        + "\",VITE_GPHARMA_PAYS:\"CI\",VITE_GPHARMA_URL:\""
                        + (donnees == null ? serveur.adresse() : donnees) + "\"};").getBytes(StandardCharsets.UTF_8),
                null));
        serveur.routeAppel("/auth/v1/token", a -> {
            JSONObject c = new JSONObject(a.corps);
            if (!"POST".equals(a.methode) || !"grant_type=password".equals(a.requete) || !CLE.equals(a.cle)
                    || !ADRESSE.equals(c.optString("email")) || !MOT_DE_PASSE.equals(c.optString("password"))) {
                return erreur(400, "{\"code\":400,\"error_code\":\"invalid_credentials\",\"msg\":\"SECRET\"}");
            }
            return Reponse.json("{\"access_token\":\"jeton-essai-" + jetons.incrementAndGet()
                    + "\",\"token_type\":\"bearer\",\"expires_in\":3600}");
        });
    }

    public static Reponse erreur(int statut, String corps) {
        return new Reponse(statut, "application/json", corps.getBytes(StandardCharsets.UTF_8), null);
    }

    /** Operation : refusee (401) sans le dernier jeton ; sinon la reponse selon les parametres recus. */
    public FauxTedis operation(String nom, Function<JSONObject, Reponse> f) {
        serveur.routeAppel("/rest/v1/rpc/" + nom,
                a -> "POST".equals(a.methode) && CLE.equals(a.cle)
                        && ("Bearer jeton-essai-" + jetons.get()).equals(a.autorisation)
                                ? f.apply(new JSONObject(a.corps))
                                : erreur(401, "{\"code\":\"PGRST301\",\"message\":\"JWT expired\"}"));
        return this;
    }

    public TransportExtranet transport() {
        return transport(MOT_DE_PASSE);
    }

    public TransportExtranet transport(String motDePasse) {
        /* page et case d'un ancien reglage : ignorees par TEDIS */
        return serveur.transportAvecConnexion(SourceExtranet.TEDIS, null, new ConnexionExtranet.Identifiants(
                IDENTIFIANT, motDePasse, "e1", "https://www.tedispharma-ci.com/login", "email"));
    }

    public List<Appel> appels(String debut) {
        return serveur.appels().stream().filter(a -> a.chemin.startsWith(debut)).collect(Collectors.toList());
    }

    @Override
    public void close() {
        serveur.close();
    }
}
