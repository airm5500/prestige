package rest.service.impl;

import dal.TUser;
import java.util.Date;
import java.util.List;
import javax.ejb.Stateless;
import javax.persistence.EntityManager;
import javax.persistence.PersistenceContext;
import org.apache.commons.lang3.StringUtils;
import util.Constant;
import toolkits.security.Md5;

/**
 * Demande du 10/12 (compte dici) : un compte marque b_CHANGE_PASSWORD = 1 recoit un mot de passe provisoire. A la
 * premiere connexion, la session n'est pas ouverte : la page de connexion demande un nouveau mot de passe ; une fois
 * change, le mot de passe provisoire ne donne plus acces. Les mots de passe ne sont jamais traces.
 */
@Stateless
public class MotDePasseProvisoire {

    /** Longueur par defaut ; celle en vigueur est le parametre KEY_MDP_LONGUEUR_MIN (voir longueurMin()). */
    public static final int LONGUEUR_MIN = LongueurMotDePasse.DEFAUT;

    @PersistenceContext(unitName = "JTA_UNIT")
    private EntityManager em;

    private TUser compte(String login, String motDePasse) {
        if (StringUtils.isBlank(login) || StringUtils.isBlank(motDePasse)) {
            return null;
        }
        List<TUser> r = em
                .createQuery("SELECT t FROM TUser t WHERE t.strLOGIN = ?1 AND t.strPASSWORD = ?2 AND t.strSTATUT = ?3",
                        TUser.class)
                .setParameter(1, login).setParameter(2, Md5.encode(motDePasse)).setParameter(3, Constant.STATUT_ENABLE)
                .setMaxResults(1).getResultList();
        return r.isEmpty() ? null : r.get(0);
    }

    /** Vrai si l'identifiant et le mot de passe sont justes et que le compte doit changer son mot de passe. */
    public boolean aChanger(String login, String motDePasse) {
        TUser u = compte(login, motDePasse);
        return u != null && Boolean.TRUE.equals(u.getBCHANGEPASSWORD());
    }

    /** Longueur minimale en vigueur (parametre de l'officine, 8 par defaut). */
    public int longueurMin() {
        return LongueurMotDePasse.lire(em);
    }

    /** Regle du nouveau mot de passe avec la longueur par defaut. */
    public static String refus(String login, String provisoire, String nouveau) {
        return refus(login, provisoire, nouveau, LONGUEUR_MIN);
    }

    /** Regle du nouveau mot de passe ; null s'il convient, sinon le message a afficher. */
    public static String refus(String login, String provisoire, String nouveau, int longueur) {
        if (StringUtils.isBlank(nouveau) || nouveau.trim().length() < longueur) {
            return "Le nouveau mot de passe doit compter au moins " + longueur + " caractères.";
        }
        if (nouveau.equals(provisoire)) {
            return "Le nouveau mot de passe doit être différent du mot de passe provisoire.";
        }
        if (login != null && nouveau.trim().equalsIgnoreCase(login.trim())) {
            return "Le nouveau mot de passe doit être différent de l'identifiant.";
        }
        return null;
    }

    /**
     * Remplace le mot de passe provisoire. Retourne null si c'est fait ; sinon le message (identifiants faux, compte
     * qui n'a rien a changer, nouveau mot de passe refuse). Rien n'est ecrit en cas de refus.
     */
    public String changer(String login, String provisoire, String nouveau) {
        TUser u = compte(login, provisoire);
        if (u == null || !Boolean.TRUE.equals(u.getBCHANGEPASSWORD())) {
            return "Identifiant ou mot de passe incorrect.";
        }
        String refus = refus(login, provisoire, nouveau, longueurMin());
        if (refus != null) {
            return refus;
        }
        u.setStrPASSWORD(Md5.encode(nouveau));
        u.setBCHANGEPASSWORD(false);
        u.setDtUPDATED(new Date());
        em.merge(u);
        em.flush();
        return null;
    }
}
